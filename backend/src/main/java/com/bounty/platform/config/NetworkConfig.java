package com.bounty.platform.config;

import com.bounty.platform.common.*;
import com.fasterxml.jackson.databind.*;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

@Component
public class NetworkConfig {
  public final String chainId, escrow, networkKey, rpcUrl;
  public final int confirmations;
  public final boolean rpcEnabled;
  private final JsonNode manifest;

  public NetworkConfig(Environment env, ResourceLoader loader, ObjectMapper mapper)
      throws Exception {
    try (var in = loader.getResource(env.getRequiredProperty("app.manifest")).getInputStream()) {
      manifest = mapper.readTree(in);
    }
    chainId = Values.uint(manifest.path("chainId").asText(), 256).toString();
    escrow =
        Values.address(manifest.path("contracts").path("BountyEscrow").path("address").asText());
    String instance = env.getProperty("app.deployment-instance", "");
    if (chainId.equals("31337") && instance.isBlank())
      throw new IllegalStateException(
          "Set DEPLOYMENT_INSTANCE to a new value after each local chain reset");
    networkKey =
        chainId
            + ":"
            + escrow
            + ":"
            + (instance.isBlank() ? manifest.path("deploymentBlock").asText() : instance);
    confirmations = env.getProperty("app.confirmations", Integer.class, 2);
    if (confirmations < 1 || confirmations > 100)
      throw new IllegalStateException("CHAIN_CONFIRMATIONS must be 1..100");
    rpcUrl = env.getRequiredProperty("app.rpc-url");
    rpcEnabled = env.getProperty("app.rpc-enabled", Boolean.class, true);
  }

  public long deploymentBlock() {
    return manifest.path("deploymentBlock").asLong();
  }

  public String address(String name) {
    return Values.address(manifest.path("contracts").path(name).path("address").asText());
  }

  public JsonNode abi(String name) {
    return manifest.path("contracts").path(name).path("abi");
  }

  public Map<String, String> contracts() {
    Map<String, String> result = new LinkedHashMap<>();
    manifest
        .path("contracts")
        .fields()
        .forEachRemaining(
            e -> result.put(e.getKey(), Values.address(e.getValue().path("address").asText())));
    return result;
  }

  public Map<String, Object> view() {
    List<Object> contracts = new ArrayList<>();
    manifest
        .path("contracts")
        .fields()
        .forEachRemaining(
            e ->
                contracts.add(
                    Values.fields(
                        "name", e.getKey(), "address", e.getValue().path("address").asText())));
    List<Object> tokens = new ArrayList<>();
    for (String name : List.of("MockUSDC", "BountyToken", "WETH"))
      tokens.add(
          Values.fields(
              "address",
              manifest.path("contracts").path(name).path("address").asText(),
              "symbol",
              name.equals("MockUSDC") ? "mUSDC" : name.equals("BountyToken") ? "BOUNTY" : "WETH",
              "decimals",
              name.equals("MockUSDC") ? 6 : 18));
    return Values.fields(
        "networkKey",
        networkKey,
        "chainId",
        chainId,
        "networkName",
        manifest.path("network").asText(),
        "deploymentBlock",
        manifest.path("deploymentBlock").asText(),
        "confirmationsRequired",
        confirmations,
        "contracts",
        contracts,
        "tokens",
        tokens);
  }
}
