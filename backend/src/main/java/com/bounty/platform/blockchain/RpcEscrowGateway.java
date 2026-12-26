package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import jakarta.annotation.PreDestroy;
import java.math.BigInteger;
import java.time.Duration;
import java.util.*;
import okhttp3.OkHttpClient;
import org.springframework.stereotype.Component;
import org.web3j.abi.*;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;
import org.web3j.protocol.*;
import org.web3j.protocol.core.*;
import org.web3j.protocol.core.methods.request.Transaction;
import org.web3j.protocol.http.HttpService;
import org.web3j.utils.Numeric;

@Component
public class RpcEscrowGateway implements EscrowGateway {
  private final Web3j web3;
  private final NetworkConfig network;
  private static final String[] STATES = {
    "Missing",
    "Open",
    "Claimed",
    "Submitted",
    "Disputed",
    "Completed",
    "Cancelled",
    "Expired",
    "Resolved"
  };

  public RpcEscrowGateway(NetworkConfig network) {
    this.network = network;
    var client =
        new OkHttpClient.Builder()
            .connectTimeout(Duration.ofSeconds(4))
            .readTimeout(Duration.ofSeconds(6))
            .callTimeout(Duration.ofSeconds(10))
            .build();
    web3 = Web3j.build(new HttpService(network.rpcUrl, client));
  }

  private List<Type> call(Function function, DefaultBlockParameter block) throws Exception {
    var result =
        web3.ethCall(
                Transaction.createEthCallTransaction(
                    null, network.escrow, FunctionEncoder.encode(function)),
                block)
            .send();
    if (result.hasError() || result.getValue() == null || result.getValue().equals("0x"))
      throw Problem.unavailable();
    return FunctionReturnDecoder.decode(result.getValue(), function.getOutputParameters());
  }

  public Observation inspect(String publisher, String metadataId) {
    if (!network.rpcEnabled) throw Problem.unavailable();
    try {
      var chain = web3.ethChainId().send();
      if (chain.hasError() || !chain.getChainId().toString().equals(network.chainId))
        throw Problem.unavailable();
      var head = web3.ethBlockNumber().send();
      if (head.hasError()) throw Problem.unavailable();
      BigInteger n = head.getBlockNumber().subtract(BigInteger.valueOf(network.confirmations - 1L));
      if (n.signum() < 0) throw Problem.unavailable();
      var block = DefaultBlockParameter.valueOf(n);
      var header = web3.ethGetBlockByNumber(block, false).send().getBlock();
      if (header == null) throw Problem.unavailable();
      var mapping =
          new Function(
              "taskByMetadata",
              List.of(
                  new Address(publisher), new Bytes32(Numeric.hexStringToByteArray(metadataId))),
              List.of(new TypeReference<Uint256>() {}));
      String id = call(mapping, block).get(0).getValue().toString();
      if (id.equals("0")) {
        var canonical = web3.ethGetBlockByNumber(block, false).send().getBlock();
        if (canonical == null || !canonical.getHash().equalsIgnoreCase(header.getHash()))
          throw Problem.unavailable();
        return new Observation(
            null,
            publisher,
            null,
            "Missing",
            null,
            0,
            0,
            null,
            null,
            n.toString(),
            header.getTimestamp().longValueExact(),
            header.getHash());
      }
      var get =
          new Function(
              "getTask",
              List.of(new Uint256(new BigInteger(id))),
              List.of(
                  new TypeReference<Address>() {},
                  new TypeReference<Address>() {},
                  new TypeReference<Uint8>() {},
                  new TypeReference<Uint256>() {},
                  new TypeReference<Uint64>() {},
                  new TypeReference<Uint64>() {},
                  new TypeReference<Bytes32>() {},
                  new TypeReference<Bytes32>() {},
                  new TypeReference<Bytes32>() {}));
      var values = call(get, block);
      if (values.size() != 9) throw Problem.unavailable();
      int status = ((BigInteger) values.get(2).getValue()).intValueExact();
      if (status < 1 || status >= STATES.length) throw Problem.unavailable();
      if (!publisher.equalsIgnoreCase(values.get(0).getValue().toString())
          || !metadataId.equalsIgnoreCase(Numeric.toHexString((byte[]) values.get(6).getValue())))
        throw Problem.unavailable();
      String worker = values.get(1).getValue().toString();
      if (new BigInteger(worker.substring(2), 16).signum() == 0) worker = null;
      var canonical = web3.ethGetBlockByNumber(block, false).send().getBlock();
      if (canonical == null || !canonical.getHash().equalsIgnoreCase(header.getHash()))
        throw Problem.unavailable();
      return new Observation(
          id,
          Values.address(publisher),
          worker == null ? null : Values.address(worker),
          STATES[status],
          values.get(3).getValue().toString(),
          ((BigInteger) values.get(4).getValue()).longValueExact(),
          ((BigInteger) values.get(5).getValue()).longValueExact(),
          Numeric.toHexString((byte[]) values.get(7).getValue()),
          Numeric.toHexString((byte[]) values.get(8).getValue()),
          n.toString(),
          header.getTimestamp().longValueExact(),
          header.getHash());
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  @PreDestroy
  public void close() {
    web3.shutdown();
  }
}
