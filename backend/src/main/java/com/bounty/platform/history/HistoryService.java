package com.bounty.platform.history;

import com.bounty.platform.blockchain.ChainSyncService;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import java.math.BigInteger;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class HistoryService {
  private final JdbcTemplate db;
  private final Values values;
  private final NetworkConfig network;
  private final ChainSyncService sync;

  public HistoryService(
      JdbcTemplate db, Values values, NetworkConfig network, ChainSyncService sync) {
    this.db = db;
    this.values = values;
    this.network = network;
    this.sync = sync;
  }

  public static int number(String value, int fallback, int max) {
    if (value == null) return fallback;
    try {
      int n = Integer.parseInt(value);
      if (n < 1 || n > max) throw Problem.bad("分页参数错误");
      return n;
    } catch (NumberFormatException e) {
      throw Problem.bad("分页参数错误");
    }
  }

  private Map<String, Object> page(
      String from,
      List<Object> args,
      Map<String, String> q,
      java.util.function.Function<Map<String, Object>, Map<String, Object>> mapper,
      String order) {
    int page = number(q.get("page"), 1, 1000000), size = number(q.get("pageSize"), 20, 100);
    long total = db.queryForObject("SELECT COUNT(*) " + from, Long.class, args.toArray());
    var a = new ArrayList<>(args);
    a.add(size);
    a.add((page - 1) * size);
    var items =
        db
            .queryForList(
                "SELECT * " + from + " ORDER BY " + order + " LIMIT ? OFFSET ?", a.toArray())
            .stream()
            .map(mapper)
            .toList();
    return Values.fields(
        "items", items, "page", page, "pageSize", size, "total", total, "sync", sync.status());
  }

  public Map<String, Object> eventView(Map<String, Object> r) {
    return Values.fields(
        "id",
        r.get("id"),
        "chainId",
        network.chainId,
        "txHash",
        r.get("tx_hash"),
        "blockNumber",
        r.get("block_number").toString(),
        "blockHash",
        r.get("block_hash"),
        "blockTime",
        r.get("block_time"),
        "logIndex",
        r.get("log_index").toString(),
        "contract",
        r.get("contract_name"),
        "contractAddress",
        r.get("contract_address"),
        "event",
        r.get("event_name"),
        "actor",
        r.get("actor"),
        "recipient",
        r.get("recipient"),
        "chainTaskId",
        r.get("chain_task_id"),
        "proposalId",
        r.get("proposal_id"),
        "data",
        values.map((String) r.get("payload")));
  }

  public Map<String, Object> events(String module, String wallet, Map<String, String> q) {
    StringBuilder sql =
        new StringBuilder("FROM chain_event WHERE network_key=? AND canonical_flag=1");
    List<Object> args = new ArrayList<>();
    args.add(network.networkKey);
    switch (module) {
      case "AMM" ->
          sql.append(" AND contract_name='AMMPair' AND event_name IN ('Mint','Burn','Swap')");
      case "STAKING" ->
          sql.append(
              " AND contract_name='Staking' AND event_name IN"
                  + " ('Staked','Unstaked','RewardPaid','RewardsFunded')");
      case "VOTES" ->
          sql.append(
              " AND contract_name='BountyGovernor' AND event_name IN"
                  + " ('VoteCast','VoteCastWithParams')");
      default -> {}
    }
    if (wallet != null) {
      wallet = Values.address(wallet);
      sql.append(" AND (actor=? OR recipient=?)");
      args.add(wallet);
      args.add(wallet);
    }
    for (String key : List.of("event", "contract", "txHash", "chainTaskId", "proposalId"))
      if (q.get(key) != null) {
        String value = q.get(key);
        if (value.length() > 100) throw Problem.bad("筛选条件过长");
        if (key.equals("txHash")) value = Values.hash(value);
        if (key.equals("proposalId") || key.equals("chainTaskId"))
          value = Values.uint(value, 256).toString();
        String column =
            switch (key) {
              case "event" -> "event_name";
              case "contract" -> "contract_name";
              case "txHash" -> "tx_hash";
              case "chainTaskId" -> "chain_task_id";
              default -> "proposal_id";
            };
        sql.append(" AND ").append(column).append("=?");
        args.add(value);
      }
    return page(
        sql.toString(), args, q, this::eventView, "block_number DESC,tx_index DESC,log_index DESC");
  }

  public Map<String, Object> transactions(String wallet, Map<String, String> q) {
    var args =
        new ArrayList<Object>(List.of(network.networkKey, wallet, network.networkKey, wallet));
    String sql =
        "FROM chain_transaction WHERE network_key=? AND canonical_flag=1 AND (from_address=? OR"
            + " tx_hash IN (SELECT tx_hash FROM chain_event WHERE network_key=? AND recipient=? AND"
            + " canonical_flag=1))";
    return page(
        sql,
        args,
        q,
        r -> {
          var events =
              db
                  .queryForList(
                      "SELECT * FROM chain_event WHERE network_key=? AND tx_hash=? AND block_hash=?"
                          + " AND canonical_flag=1 ORDER BY log_index",
                      network.networkKey,
                      r.get("tx_hash"),
                      r.get("block_hash"))
                  .stream()
                  .map(this::eventView)
                  .toList();
          return Values.fields(
              "txHash",
              r.get("tx_hash"),
              "blockNumber",
              r.get("block_number").toString(),
              "blockHash",
              r.get("block_hash"),
              "blockTime",
              r.get("block_time"),
              "from",
              r.get("from_address"),
              "to",
              r.get("to_address"),
              "status",
              "CONFIRMED",
              "events",
              events);
        },
        "block_number DESC,tx_hash DESC");
  }

  public Map<String, Object> registrations(String wallet, Map<String, String> q) {
    String sql = "FROM task_transaction WHERE network_key=? AND registered_by=?";
    var args = new ArrayList<Object>(List.of(network.networkKey, wallet));
    if (q.get("status") != null) {
      if (!Set.of("PENDING", "CONFIRMED", "FAILED", "REORGED").contains(q.get("status")))
        throw Problem.bad("交易状态错误");
      sql += " AND status=?";
      args.add(q.get("status"));
    }
    return page(
        sql,
        args,
        q,
        r ->
            Values.fields(
                "id",
                r.get("id"),
                "taskId",
                r.get("task_id"),
                "action",
                r.get("action"),
                "txHash",
                r.get("tx_hash"),
                "status",
                r.get("status"),
                "blockNumber",
                r.get("block_number"),
                "blockHash",
                r.get("block_hash"),
                "confirmations",
                r.get("confirmations"),
                "failureReason",
                r.get("failure_reason"),
                "lastCheckedAt",
                r.get("last_checked_at"),
                "createdAt",
                r.get("created_at")),
        "created_at DESC,id DESC");
  }

  public Map<String, Object> chainTasks(Map<String, String> q) {
    String sql = "FROM chain_task WHERE network_key=?";
    var args = new ArrayList<Object>(List.of(network.networkKey));
    if (q.get("publisher") != null) {
      sql += " AND publisher=?";
      args.add(Values.address(q.get("publisher")));
    }
    if (q.get("worker") != null) {
      sql += " AND worker=?";
      args.add(Values.address(q.get("worker")));
    }
    return page(
        sql,
        args,
        q,
        r -> {
          var p = values.map((String) r.get("payload"));
          p.put("lastSyncedBlock", r.get("last_block").toString());
          var associated =
              db.queryForList(
                  "SELECT id FROM task_info WHERE network_key=? AND publisher=? AND metadata_id=?",
                  network.networkKey,
                  r.get("publisher"),
                  r.get("metadata_id"));
          p.put("offchainTaskId", associated.isEmpty() ? null : associated.get(0).get("id"));
          return p;
        },
        "last_block DESC,chain_task_id DESC");
  }

  public Map<String, Object> overview(String wallet) {
    List<Map<String, Object>> tasks =
        wallet == null
            ? db.queryForList("SELECT * FROM chain_task WHERE network_key=?", network.networkKey)
            : db.queryForList(
                "SELECT * FROM chain_task WHERE network_key=? AND (publisher=? OR worker=?)",
                network.networkKey,
                wallet,
                wallet);
    Map<String, Long> counts = new LinkedHashMap<>();
    BigInteger locked = BigInteger.ZERO, paid = BigInteger.ZERO, refunded = BigInteger.ZERO;
    long published = 0, claimed = 0;
    for (var row : tasks) {
      var p = values.map((String) row.get("payload"));
      String state = (String) p.get("status");
      counts.merge(state, 1L, Long::sum);
      if (wallet != null && wallet.equals(p.get("publisher"))) published++;
      if (wallet != null && wallet.equals(p.get("worker"))) claimed++;
      if (Set.of("Open", "Claimed", "Submitted", "Disputed").contains(state))
        locked = locked.add(new BigInteger(p.get("bountyAmount").toString()));
      if (wallet == null || wallet.equals(p.get("worker")))
        paid = paid.add(new BigInteger(p.getOrDefault("workerAmount", "0").toString()));
      if (wallet == null || wallet.equals(p.get("publisher")))
        refunded = refunded.add(new BigInteger(p.getOrDefault("publisherRefund", "0").toString()));
    }
    String extra = wallet == null ? "" : " AND (actor=? OR recipient=?)";
    List<Object> args = new ArrayList<>(List.of(network.networkKey));
    if (wallet != null) {
      args.add(wallet);
      args.add(wallet);
    }
    long swapCount =
        db.queryForObject(
            "SELECT COUNT(*) FROM chain_event WHERE network_key=? AND canonical_flag=1 AND"
                + " contract_name='AMMPair' AND event_name='Swap'"
                + extra,
            Long.class,
            args.toArray());
    BigInteger cashVolume = BigInteger.ZERO, bountyVolume = BigInteger.ZERO;
    for (var r :
        db.queryForList(
            "SELECT payload FROM chain_event WHERE network_key=? AND canonical_flag=1 AND"
                + " contract_name='AMMPair' AND event_name='Swap'"
                + extra,
            args.toArray())) {
      var p = values.map((String) r.get("payload"));
      BigInteger amount = new BigInteger(p.get("amountIn").toString());
      if (network.address("MockUSDC").equals(p.get("tokenIn"))) cashVolume = cashVolume.add(amount);
      if (network.address("BountyToken").equals(p.get("tokenIn")))
        bountyVolume = bountyVolume.add(amount);
    }
    long proposals =
        db.queryForObject(
            "SELECT COUNT(*) FROM chain_event WHERE network_key=? AND canonical_flag=1 AND"
                + " event_name='ProposalCreated'"
                + extra,
            Long.class,
            args.toArray());
    return Values.fields(
        "taskCount",
        tasks.size(),
        "taskStatusCounts",
        counts,
        "publishedTaskCount",
        wallet == null ? tasks.size() : published,
        "claimedTaskCount",
        wallet == null ? null : claimed,
        "lockedBountyAmount",
        locked.toString(),
        "workerPaidAmount",
        paid.toString(),
        "publisherRefundAmount",
        refunded.toString(),
        "swapCount",
        swapCount,
        "swapInputVolume",
        Values.fields("mUSDC", cashVolume.toString(), "BOUNTY", bountyVolume.toString()),
        "proposalCount",
        proposals,
        "sync",
        sync.status());
  }

  public Map<String, Object> activity(String wallet, Map<String, String> query) {
    int days = number(query.get("days"), 7, 90);
    var today = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
    var first = today.minusDays(days - 1L);
    Map<String, Map<String, Object>> daily = new LinkedHashMap<>();
    for (int i = 0; i < days; i++) {
      String date = first.plusDays(i).toString();
      daily.put(
          date,
          Values.fields(
              "date",
              date,
              "createdTasks",
              0L,
              "completedTasks",
              0L,
              "swapCount",
              0L,
              "stakingOperations",
              0L,
              "proposalCount",
              0L,
              "voteCount",
              0L,
              "workerPaidAmount",
              "0"));
    }
    var args =
        new ArrayList<Object>(
            List.of(
                network.networkKey,
                first.atStartOfDay(java.time.ZoneOffset.UTC).toEpochSecond(),
                today.plusDays(1).atStartOfDay(java.time.ZoneOffset.UTC).toEpochSecond()));
    String filter = "";
    if (wallet != null) {
      wallet = Values.address(wallet);
      filter = " AND (actor=? OR recipient=?)";
      args.add(wallet);
      args.add(wallet);
    }
    for (var r :
        db.queryForList(
            "SELECT event_name,block_time,payload FROM chain_event WHERE network_key=? AND"
                + " canonical_flag=1 AND block_time>=? AND block_time<?"
                + filter,
            args.toArray())) {
      String date =
          java.time.Instant.ofEpochSecond(((Number) r.get("block_time")).longValue())
              .atZone(java.time.ZoneOffset.UTC)
              .toLocalDate()
              .toString();
      var day = daily.get(date);
      if (day == null) continue;
      String event = r.get("event_name").toString();
      String field =
          switch (event) {
            case "TaskCreated" -> "createdTasks";
            case "TaskCompleted", "DisputeResolved" -> "completedTasks";
            case "Swap" -> "swapCount";
            case "Staked", "Unstaked", "RewardPaid", "RewardsFunded" -> "stakingOperations";
            case "ProposalCreated" -> "proposalCount";
            case "VoteCast", "VoteCastWithParams" -> "voteCount";
            default -> null;
          };
      if (field != null) day.put(field, ((Number) day.get(field)).longValue() + 1);
      if (event.equals("TaskCompleted") || event.equals("DisputeResolved")) {
        var payload = values.map((String) r.get("payload"));
        String amount =
            payload.get(event.equals("TaskCompleted") ? "amount" : "workerAmount").toString();
        day.put(
            "workerPaidAmount",
            new BigInteger(day.get("workerPaidAmount").toString())
                .add(new BigInteger(amount))
                .toString());
      }
    }
    return Values.fields(
        "timezone",
        "UTC",
        "days",
        days,
        "items",
        new ArrayList<>(daily.values()),
        "sync",
        sync.status());
  }
}
