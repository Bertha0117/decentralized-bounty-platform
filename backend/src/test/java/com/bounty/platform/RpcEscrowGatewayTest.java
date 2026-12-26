package com.bounty.platform;

import static org.junit.jupiter.api.Assertions.*;

import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.Problem;
import com.bounty.platform.config.NetworkConfig;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.mock.env.MockEnvironment;

class RpcEscrowGatewayTest {
  String word(String hex) {
    return "0".repeat(64 - hex.length()) + hex;
  }

  @Test
  void decodesRealAbiLayoutAndRejectsWrongNetwork() throws Exception {
    var mapper = new ObjectMapper();
    var wrongChain = new AtomicBoolean(false);
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    String publisher = "0x" + "1".repeat(40),
        worker = "0x" + "2".repeat(40),
        metadata = "0x" + "3".repeat(64);
    server.createContext(
        "/",
        exchange -> {
          var req = mapper.readTree(exchange.getRequestBody());
          String method = req.get("method").asText();
          Object result;
          switch (method) {
            case "eth_chainId" -> result = wrongChain.get() ? "0x1" : "0xaa36a7";
            case "eth_blockNumber" -> result = "0x100";
            case "eth_getBlockByNumber" ->
                result =
                    Map.of(
                        "number", "0xff", "timestamp", "0x6553f100", "hash", "0x" + "f".repeat(64));
            case "eth_call" -> {
              String input = req.get("params").get(0).get("data").asText();
              result =
                  input.length() == 138
                      ? "0x" + word("2a")
                      : "0x"
                          + word(publisher.substring(2))
                          + word(worker.substring(2))
                          + word("2")
                          + word("5f5e100")
                          + word("77359400")
                          + word("0")
                          + metadata.substring(2)
                          + word("0")
                          + word("0");
            }
            default -> throw new IllegalStateException(method);
          }
          byte[] response =
              mapper.writeValueAsBytes(
                  Map.of("jsonrpc", "2.0", "id", req.get("id").asInt(), "result", result));
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, response.length);
          exchange.getResponseBody().write(response);
          exchange.close();
        });
    server.start();
    var env =
        new MockEnvironment()
            .withProperty("app.manifest", "classpath:deployments/sepolia/platform.json")
            .withProperty("app.rpc-url", "http://127.0.0.1:" + server.getAddress().getPort())
            .withProperty("app.rpc-enabled", "true")
            .withProperty("app.confirmations", "2");
    var gateway = new RpcEscrowGateway(new NetworkConfig(env, new DefaultResourceLoader(), mapper));
    try {
      var actual = gateway.inspect(publisher, metadata);
      assertEquals("42", actual.taskId());
      assertEquals(worker, actual.worker());
      assertEquals("Claimed", actual.status());
      assertEquals("100000000", actual.bounty());
      assertEquals("255", actual.blockNumber());
      wrongChain.set(true);
      assertThrows(Problem.class, () -> gateway.inspect(publisher, metadata));
    } finally {
      gateway.close();
      server.stop(0);
    }
  }
}
