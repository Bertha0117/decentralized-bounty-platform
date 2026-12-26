package com.bounty.platform.governance;

import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.bounty.platform.history.HistoryService;
import java.math.BigInteger;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.web3j.abi.*;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;
import org.web3j.crypto.Hash;

@Service
public class GovernanceService {
  private final JdbcTemplate db;
  private final Values values;
  private final NetworkConfig network;
  private final ChainSyncService sync;
  private final ChainClient rpc;
  private final ContractReadService reads;
  private static final String[] STATES = {
    "Pending", "Active", "Canceled", "Defeated", "Succeeded", "Queued", "Expired", "Executed"
  };

  public GovernanceService(
      JdbcTemplate db,
      Values values,
      NetworkConfig network,
      ChainSyncService sync,
      ChainClient rpc,
      ContractReadService reads) {
    this.db = db;
    this.values = values;
    this.network = network;
    this.sync = sync;
    this.rpc = rpc;
    this.reads = reads;
  }

  private Map<String, Object> proposal(Map<String, Object> event) {
    var p = values.map((String) event.get("payload"));
    p.put("createdTxHash", event.get("tx_hash"));
    p.put("createdBlock", event.get("block_number").toString());
    p.put("descriptionHash", Hash.sha3String(p.get("description").toString()));
    p.put("cachedState", "AwaitingChainRead");
    var terminal =
        db.queryForList(
            "SELECT event_name FROM chain_event WHERE network_key=? AND canonical_flag=1 AND"
                + " proposal_id=? AND event_name IN ('ProposalCanceled','ProposalExecuted') ORDER"
                + " BY block_number DESC,log_index DESC LIMIT 1",
            network.networkKey,
            p.get("proposalId"));
    if (!terminal.isEmpty())
      p.put(
          "cachedState",
          terminal.get(0).get("event_name").equals("ProposalExecuted") ? "Executed" : "Canceled");
    Map<String, Object> s = sync.status();
    if (terminal.isEmpty() && s.get("observedHead") != null) {
      long head = Long.parseLong(s.get("observedHead").toString());
      if (head <= Long.parseLong(p.get("voteStart").toString())) p.put("cachedState", "Pending");
      else if (head <= Long.parseLong(p.get("voteEnd").toString())) p.put("cachedState", "Active");
    }
    p.put("dispute", dispute(p));
    return p;
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> dispute(Map<String, Object> p) {
    try {
      var targets = (List<String>) p.get("targets");
      var amounts = (List<String>) p.get("values");
      var calls = (List<String>) p.get("calldatas");
      if (targets.size() != 1
          || !targets.get(0).equals(network.escrow)
          || !amounts.equals(List.of("0"))
          || calls.size() != 1) return null;
      String selector =
          FunctionEncoder.encode(
                  new Function("resolveDispute", List.of(new Uint256(0), new Uint16(0)), List.of()))
              .substring(0, 10);
      String data = calls.get(0);
      if (data.length() != 138 || !data.startsWith(selector)) return null;
      String taskId = new BigInteger(data.substring(10, 74), 16).toString();
      int bps = new BigInteger(data.substring(74), 16).intValueExact();
      if (bps < 0 || bps > 10000) return null;
      return Values.fields(
          "escrowAddress", network.escrow, "chainTaskId", taskId, "workerBps", bps);
    } catch (Exception e) {
      return null;
    }
  }

  public Map<String, Object> list(Map<String, String> q) {
    int page = HistoryService.number(q.get("page"), 1, 1000000),
        size = HistoryService.number(q.get("pageSize"), 20, 100);
    String where =
        " WHERE network_key=? AND canonical_flag=1 AND contract_name='BountyGovernor' AND"
            + " event_name='ProposalCreated'";
    List<Object> args = new ArrayList<>(List.of(network.networkKey));
    if (q.get("proposer") != null) {
      where += " AND recipient=?";
      args.add(Values.address(q.get("proposer")));
    }
    long total =
        db.queryForObject("SELECT COUNT(*) FROM chain_event" + where, Long.class, args.toArray());
    args.add(size);
    args.add((page - 1) * size);
    var items =
        db
            .queryForList(
                "SELECT * FROM chain_event"
                    + where
                    + " ORDER BY block_number DESC,log_index DESC LIMIT ? OFFSET ?",
                args.toArray())
            .stream()
            .map(this::proposal)
            .toList();
    return Values.fields(
        "items", items, "page", page, "pageSize", size, "total", total, "sync", sync.status());
  }

  public Map<String, Object> cached(String id) {
    id = Values.uint(id, 256).toString();
    var rows =
        db.queryForList(
            "SELECT * FROM chain_event WHERE network_key=? AND canonical_flag=1 AND"
                + " contract_name='BountyGovernor' AND event_name='ProposalCreated' AND"
                + " proposal_id=?",
            network.networkKey,
            id);
    if (rows.isEmpty()) throw new Problem(404, "PROPOSAL_NOT_FOUND", "当前同步范围内没有该提案");
    return proposal(rows.get(0));
  }

  public Map<String, Object> detail(String id) {
    var p = cached(id);
    long block = reads.confirmed();
    String hash = rpc.header(block).hash(), contract = network.address("BountyGovernor");
    var number = new Uint256(Values.uint(id, 256));
    String state = reads.uint(contract, "state", List.of(number), block);
    int code = Integer.parseInt(state);
    if (code < 0 || code >= STATES.length) throw Problem.unavailable();
    String snapshot = reads.uint(contract, "proposalSnapshot", List.of(number), block);
    var votes =
        rpc.call(
            contract,
            new Function(
                "proposalVotes",
                List.of(number),
                List.of(
                    new TypeReference<Uint256>() {},
                    new TypeReference<Uint256>() {},
                    new TypeReference<Uint256>() {})),
            block);
    p.putAll(
        Values.fields(
            "state",
            STATES[code],
            "stateCode",
            code,
            "snapshotBlock",
            snapshot,
            "deadlineBlock",
            reads.uint(contract, "proposalDeadline", List.of(number), block),
            "againstVotes",
            votes.get(0).getValue().toString(),
            "forVotes",
            votes.get(1).getValue().toString(),
            "abstainVotes",
            votes.get(2).getValue().toString(),
            "quorum",
            new BigInteger(snapshot).compareTo(BigInteger.valueOf(block)) < 0
                ? reads.uint(
                    contract, "quorum", List.of(new Uint256(new BigInteger(snapshot))), block)
                : null,
            "asOfBlock",
            Long.toString(block)));
    if (!rpc.header(block).hash().equals(hash)) throw Problem.unavailable();
    return p;
  }
}
