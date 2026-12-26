package com.bounty.platform;

import static org.junit.jupiter.api.Assertions.*;

import com.bounty.platform.blockchain.RpcEscrowGateway;
import com.bounty.platform.config.NetworkConfig;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.mock.env.MockEnvironment;
import org.web3j.abi.*;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;
import org.web3j.protocol.Web3j;
import org.web3j.protocol.core.DefaultBlockParameterName;
import org.web3j.protocol.core.methods.request.Transaction;
import org.web3j.protocol.http.HttpService;
import org.web3j.utils.Numeric;

/** Explicit opt-in, read-only checks against the supplied deployment. Never sends a transaction. */
@EnabledIfEnvironmentVariable(named = "RUN_SEPOLIA_READ_TEST", matches = "true")
class SepoliaReadOnlyTest {
  @Test
  void historicalTasksMatchConfirmedDeployment() throws Exception {
    String rpc =
        System.getenv()
            .getOrDefault("SEPOLIA_RPC_URL", "https://ethereum-sepolia-rpc.publicnode.com");
    var env =
        new MockEnvironment()
            .withProperty("app.manifest", "classpath:deployments/sepolia/platform.json")
            .withProperty("app.rpc-url", rpc)
            .withProperty("app.confirmations", "2");
    var network = new NetworkConfig(env, new DefaultResourceLoader(), new ObjectMapper());
    var gateway = new RpcEscrowGateway(network);
    var client = Web3j.build(new HttpService(rpc));
    try {
      for (int id : List.of(1, 2)) {
        var function =
            new Function(
                "getTask",
                List.of(new Uint256(id)),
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
        var result =
            client
                .ethCall(
                    Transaction.createEthCallTransaction(
                        null, network.escrow, FunctionEncoder.encode(function)),
                    DefaultBlockParameterName.LATEST)
                .send();
        assertFalse(result.hasError());
        var decoded =
            FunctionReturnDecoder.decode(result.getValue(), function.getOutputParameters());
        var observation =
            gateway.inspect(
                decoded.get(0).getValue().toString(),
                Numeric.toHexString((byte[]) decoded.get(6).getValue()));
        assertEquals(Integer.toString(id), observation.taskId());
        assertEquals(id == 1 ? "Completed" : "Resolved", observation.status());
      }
    } finally {
      gateway.close();
      client.shutdown();
    }
  }
}
