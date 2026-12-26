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
import org.web3j.protocol.*;
import org.web3j.protocol.core.*;
import org.web3j.protocol.core.methods.request.EthFilter;
import org.web3j.protocol.core.methods.response.Log;
import org.web3j.protocol.http.HttpService;

@Component
public class Web3jChainClient implements ChainClient {
  private final NetworkConfig network;
  private final Web3j web3;

  public Web3jChainClient(NetworkConfig network) {
    this.network = network;
    var client =
        new OkHttpClient.Builder()
            .connectTimeout(Duration.ofSeconds(4))
            .readTimeout(Duration.ofSeconds(12))
            .callTimeout(Duration.ofSeconds(15))
            .build();
    web3 = Web3j.build(new HttpService(network.rpcUrl, client));
  }

  private void enabled() {
    if (!network.rpcEnabled) throw Problem.unavailable();
  }

  private DefaultBlockParameter at(long n) {
    return DefaultBlockParameter.valueOf(BigInteger.valueOf(n));
  }

  public long head() {
    enabled();
    try {
      var id = web3.ethChainId().send();
      if (id.hasError() || !id.getChainId().toString().equals(network.chainId))
        throw Problem.unavailable();
      var r = web3.ethBlockNumber().send();
      if (r.hasError()) throw Problem.unavailable();
      return r.getBlockNumber().longValueExact();
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  public Header header(long n) {
    enabled();
    try {
      var r = web3.ethGetBlockByNumber(at(n), false).send();
      var b = r.getBlock();
      if (r.hasError() || b == null || b.getHash() == null) throw Problem.unavailable();
      return new Header(n, b.getHash().toLowerCase(Locale.ROOT), b.getTimestamp().longValueExact());
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  public List<Log> logs(long from, long to, List<String> addresses) {
    enabled();
    try {
      var r = web3.ethGetLogs(new EthFilter(at(from), at(to), addresses)).send();
      if (r.hasError() || r.getLogs() == null) throw Problem.unavailable();
      List<Log> result = new ArrayList<>();
      for (var x : r.getLogs()) result.add((Log) x.get());
      return result;
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  public Optional<Transaction> transaction(String hash) {
    enabled();
    try {
      var r = web3.ethGetTransactionByHash(hash).send();
      if (r.hasError()) throw Problem.unavailable();
      return r.getTransaction()
          .map(
              t ->
                  new Transaction(
                      t.getHash(),
                      Values.address(t.getFrom()),
                      t.getTo() == null ? null : Values.address(t.getTo()),
                      t.getInput(),
                      t.getBlockNumber() == null ? null : t.getBlockNumber().longValueExact(),
                      t.getBlockHash()));
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  public Optional<Receipt> receipt(String hash) {
    enabled();
    try {
      var r = web3.ethGetTransactionReceipt(hash).send();
      if (r.hasError()) throw Problem.unavailable();
      return r.getTransactionReceipt()
          .map(
              t ->
                  new Receipt(
                      t.getTransactionHash(),
                      t.isStatusOK(),
                      t.getBlockNumber().longValueExact(),
                      t.getBlockHash(),
                      t.getLogs()));
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  public List<Type> call(String address, Function f, long block) {
    enabled();
    try {
      var t =
          org.web3j.protocol.core.methods.request.Transaction.createEthCallTransaction(
              null, address, FunctionEncoder.encode(f));
      var r = web3.ethCall(t, at(block)).send();
      if (r.hasError() || r.getValue() == null || r.getValue().equals("0x"))
        throw Problem.unavailable();
      return FunctionReturnDecoder.decode(r.getValue(), f.getOutputParameters());
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  public String balance(String address, long block) {
    enabled();
    try {
      var r = web3.ethGetBalance(address, at(block)).send();
      if (r.hasError()) throw Problem.unavailable();
      return r.getBalance().toString();
    } catch (Exception e) {
      throw Problem.unavailable();
    }
  }

  @PreDestroy
  public void close() {
    web3.shutdown();
  }
}
