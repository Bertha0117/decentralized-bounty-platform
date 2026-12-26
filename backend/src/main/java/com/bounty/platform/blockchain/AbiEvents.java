package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import org.springframework.stereotype.Component;
import org.web3j.abi.*;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;
import org.web3j.crypto.Hash;
import org.web3j.protocol.core.methods.response.Log;
import org.web3j.utils.Numeric;

@Component
public class AbiEvents {
  private final Map<String, Map<String, Definition>> events = new HashMap<>();

  public record Definition(String name, JsonNode inputs) {}

  public record Decoded(String contract, String name, Map<String, Object> values) {}

  public AbiEvents(NetworkConfig network) {
    for (String contract : network.contracts().keySet()) register(contract, network.abi(contract));
  }

  private void register(String contract, JsonNode abi) {
    var byTopic = new HashMap<String, Definition>();
    for (var item : abi) {
      if (!item.path("type").asText().equals("event")
          || !tracked(contract, item.path("name").asText())) continue;
      List<String> types = new ArrayList<>();
      for (var input : item.path("inputs")) types.add(input.path("type").asText());
      String signature = item.path("name").asText() + "(" + String.join(",", types) + ")";
      byTopic.put(
          Hash.sha3String(signature),
          new Definition(item.path("name").asText(), item.path("inputs")));
    }
    events.put(contract, byTopic);
  }

  private boolean tracked(String c, String e) {
    return switch (c) {
      case "BountyEscrow" ->
          Set.of(
                  "TaskCreated",
                  "TaskClaimed",
                  "WorkSubmitted",
                  "TaskCompleted",
                  "TaskCancelled",
                  "TaskExpired",
                  "DisputeOpened",
                  "DisputeResolved")
              .contains(e);
      case "AMMFactory" -> e.equals("PairCreated");
      case "AMMPair" -> Set.of("Mint", "Burn", "Swap", "Sync", "Transfer").contains(e);
      case "Staking" -> Set.of("Staked", "Unstaked", "RewardPaid", "RewardsFunded").contains(e);
      case "BountyGovernor" ->
          Set.of(
                  "ProposalCreated",
                  "ProposalCanceled",
                  "ProposalExecuted",
                  "VoteCast",
                  "VoteCastWithParams")
              .contains(e);
      case "MockUSDC", "BountyToken" -> Set.of("Transfer", "Approval").contains(e);
      case "WETH" -> Set.of("Transfer", "Approval", "Deposit", "Withdrawal").contains(e);
      default -> false;
    };
  }

  private TypeReference<?> reference(String type, boolean indexed) {
    return switch (type) {
      case "address" -> new TypeReference<Address>(indexed) {};
      case "bytes32" -> new TypeReference<Bytes32>(indexed) {};
      case "string" -> new TypeReference<Utf8String>(indexed) {};
      case "bytes" -> new TypeReference<DynamicBytes>(indexed) {};
      case "address[]" -> new TypeReference<DynamicArray<Address>>() {};
      case "uint256[]" -> new TypeReference<DynamicArray<Uint256>>() {};
      case "string[]" -> new TypeReference<DynamicArray<Utf8String>>() {};
      case "bytes[]" -> new TypeReference<DynamicArray<DynamicBytes>>() {};
      default -> {
        if (!type.matches("uint(8|16|32|64|112|128|256)"))
          throw new IllegalStateException("Unsupported ABI type " + type);
        yield new TypeReference<Uint256>(indexed) {};
      }
    };
  }

  private Object value(Type<?> t) {
    Object v = t.getValue();
    if (v instanceof byte[] bytes) return Numeric.toHexString(bytes);
    if (v instanceof java.math.BigInteger n) return n.toString();
    if (v instanceof List<?> list) return list.stream().map(x -> value((Type<?>) x)).toList();
    if (t instanceof Address) return Values.address(v.toString());
    return v;
  }

  @SuppressWarnings({"unchecked", "rawtypes"})
  public Optional<Decoded> decode(String contract, Log log) {
    if (log.getTopics() == null || log.getTopics().isEmpty()) return Optional.empty();
    var definition = events.getOrDefault(contract, Map.of()).get(log.getTopics().get(0));
    if (definition == null) return Optional.empty();
    List<TypeReference<Type>> ordinary = new ArrayList<>();
    for (var input : definition.inputs())
      if (!input.path("indexed").asBoolean())
        ordinary.add((TypeReference) reference(input.path("type").asText(), false));
    var data = FunctionReturnDecoder.decode(log.getData(), ordinary);
    int topic = 1, index = 0;
    Map<String, Object> result = new LinkedHashMap<>();
    for (var input : definition.inputs()) {
      Type decoded;
      if (input.path("indexed").asBoolean()) {
        if (topic >= log.getTopics().size())
          throw new IllegalStateException("Missing indexed ABI field");
        decoded =
            FunctionReturnDecoder.decodeIndexedValue(
                log.getTopics().get(topic++), reference(input.path("type").asText(), true));
      } else {
        if (index >= data.size()) throw new IllegalStateException("Missing ABI data field");
        decoded = data.get(index++);
      }
      result.put(input.path("name").asText(), value(decoded));
    }
    return Optional.of(new Decoded(contract, definition.name(), result));
  }
}
