package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import java.time.Instant;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.web3j.protocol.core.methods.response.Log;

@Service
public class ChainSyncService {
  private final JdbcTemplate db;
  private final Values values;
  private final NetworkConfig network;
  private final ChainClient rpc;
  private final AbiEvents abi;
  private final TaskProjection projection;
  private final TransactionTemplate transaction;
  private final int batchSize;
  private final boolean enabled;

  public ChainSyncService(
      JdbcTemplate db,
      Values values,
      NetworkConfig network,
      ChainClient rpc,
      AbiEvents abi,
      TaskProjection projection,
      PlatformTransactionManager manager,
      Environment env) {
    this.db = db;
    this.values = values;
    this.network = network;
    this.rpc = rpc;
    this.abi = abi;
    this.projection = projection;
    transaction = new TransactionTemplate(manager);
    batchSize = env.getProperty("app.sync.batch-size", Integer.class, 500);
    enabled = env.getProperty("app.sync.enabled", Boolean.class, true);
    if (batchSize < 1 || batchSize > 2000)
      throw new IllegalStateException("Sync batch size must be 1..2000");
  }

  private void ensure() {
    if (db.queryForObject(
            "SELECT COUNT(*) FROM chain_sync_state WHERE network_key=?",
            Long.class,
            network.networkKey)
        == 0) {
      try {
        db.update(
            "INSERT INTO chain_sync_state(network_key,next_block,updated_at) VALUES(?,?,?)",
            network.networkKey,
            network.deploymentBlock(),
            Instant.now().toString());
      } catch (org.springframework.dao.DuplicateKeyException ignored) {
      }
    }
  }

  public Map<String, Object> status() {
    ensure();
    var s =
        db.queryForMap("SELECT * FROM chain_sync_state WHERE network_key=?", network.networkKey);
    Long last = s.get("last_block") == null ? null : ((Number) s.get("last_block")).longValue();
    Long head =
        s.get("observed_head") == null ? null : ((Number) s.get("observed_head")).longValue();
    return Values.fields(
        "enabled",
        enabled && network.rpcEnabled,
        "networkKey",
        network.networkKey,
        "deploymentBlock",
        Long.toString(network.deploymentBlock()),
        "nextBlock",
        s.get("next_block").toString(),
        "lastSyncedBlock",
        last == null ? null : last.toString(),
        "observedHead",
        head == null ? null : head.toString(),
        "confirmationsRequired",
        network.confirmations,
        "caughtUp",
        last != null && head != null && last >= head - network.confirmations + 1,
        "lastSuccessAt",
        s.get("last_success_at"),
        "lastError",
        s.get("last_error"));
  }

  public synchronized void syncOnce() {
    ensure();
    try {
      transaction.executeWithoutResult(ignored -> scan());
    } catch (RuntimeException e) {
      db.update(
          "UPDATE chain_sync_state SET last_error=?,updated_at=? WHERE network_key=?",
          e instanceof Problem p ? p.code : "SYNC_FAILED",
          Instant.now().toString(),
          network.networkKey);
      throw e;
    }
  }

  private void scan() {
    var state =
        db.queryForMap(
            "SELECT * FROM chain_sync_state WHERE network_key=? FOR UPDATE", network.networkKey);
    long head = rpc.head(), confirmed = head - network.confirmations + 1L;
    Long last =
        state.get("last_block") == null ? null : ((Number) state.get("last_block")).longValue();
    if (last != null
        && (last > confirmed || !rpc.header(last).hash().equals(state.get("last_hash"))))
      rewind(confirmed);
    state =
        db.queryForMap("SELECT * FROM chain_sync_state WHERE network_key=?", network.networkKey);
    long from = ((Number) state.get("next_block")).longValue();
    if (from > confirmed) {
      db.update(
          "UPDATE chain_sync_state SET"
              + " observed_head=?,last_success_at=?,last_error=NULL,updated_at=? WHERE"
              + " network_key=?",
          head,
          Instant.now().toString(),
          Instant.now().toString(),
          network.networkKey);
      return;
    }
    long to = Math.min(confirmed, from + batchSize - 1L);
    var end = rpc.header(to);
    Map<String, String> route = new LinkedHashMap<>();
    network.contracts().forEach((name, address) -> route.put(address, name));
    for (var pair :
        db.queryForList(
            "SELECT address FROM chain_pair WHERE network_key=? AND creation_block<=?",
            network.networkKey,
            to)) route.put((String) pair.get("address"), "AMMPair");
    List<Log> logs = new ArrayList<>(rpc.logs(from, to, new ArrayList<>(route.keySet())));
    Set<String> addedPairs = new LinkedHashSet<>();
    for (var log : logs) {
      if (!network.address("AMMFactory").equalsIgnoreCase(log.getAddress())) continue;
      abi.decode("AMMFactory", log)
          .ifPresent(
              event -> {
                String address = Values.address(event.values().get("pair").toString());
                if (!route.containsKey(address)) {
                  route.put(address, "AMMPair");
                  addedPairs.add(address);
                }
              });
    }
    if (!addedPairs.isEmpty()) logs.addAll(rpc.logs(from, to, new ArrayList<>(addedPairs)));
    logs.sort(
        Comparator.comparing(Log::getBlockNumber)
            .thenComparing(Log::getTransactionIndex)
            .thenComparing(Log::getLogIndex));
    Map<Long, ChainClient.Header> headers = new HashMap<>();
    headers.put(to, end);
    Map<String, ChainClient.Transaction> transactions = new HashMap<>();
    Set<String> seen = new HashSet<>();
    Set<String> changedTasks = new HashSet<>();
    for (var log : logs) {
      String key = log.getTransactionHash() + ":" + log.getLogIndex() + ":" + log.getBlockHash();
      if (!seen.add(key)) continue;
      long number = log.getBlockNumber().longValueExact();
      if (number < from || number > to || log.isRemoved()) throw Problem.unavailable();
      String contract = route.get(Values.address(log.getAddress()));
      if (contract == null) continue;
      var decoded = abi.decode(contract, log);
      if (decoded.isEmpty()) continue;
      var header = headers.computeIfAbsent(number, rpc::header);
      if (!header.hash().equalsIgnoreCase(log.getBlockHash())) throw Problem.unavailable();
      var tx =
          transactions.computeIfAbsent(
              log.getTransactionHash(),
              hash -> rpc.transaction(hash).orElseThrow(Problem::unavailable));
      if (tx.block() == null
          || tx.block() != number
          || !log.getBlockHash().equalsIgnoreCase(tx.blockHash())
          || !log.getTransactionHash().equalsIgnoreCase(tx.hash())) throw Problem.unavailable();
      boolean inserted = store(log, decoded.get(), tx, header);
      if (decoded.get().name().equals("PairCreated")) pair(decoded.get().values(), number);
      if (inserted && contract.equals("BountyEscrow")) {
        taskEvent(decoded.get().name(), decoded.get().values(), number);
        changedTasks.add(decoded.get().values().get("taskId").toString());
      }
    }
    if (!rpc.header(to).hash().equalsIgnoreCase(end.hash())) throw Problem.unavailable();
    for (String id : changedTasks) bridge(id);
    db.update(
        "INSERT INTO chain_sync_anchor(network_key,block_number,block_hash) VALUES(?,?,?)",
        network.networkKey,
        to,
        end.hash());
    db.update(
        "UPDATE chain_sync_state SET"
            + " next_block=?,last_block=?,last_hash=?,observed_head=?,last_success_at=?,last_error=NULL,updated_at=?"
            + " WHERE network_key=?",
        to + 1,
        to,
        end.hash(),
        head,
        Instant.now().toString(),
        Instant.now().toString(),
        network.networkKey);
  }

  private boolean store(
      Log log, AbiEvents.Decoded event, ChainClient.Transaction tx, ChainClient.Header header) {
    var existing =
        db.queryForList(
            "SELECT id,canonical_flag FROM chain_event WHERE network_key=? AND tx_hash=? AND"
                + " log_index=? AND block_hash=?",
            network.networkKey,
            log.getTransactionHash(),
            log.getLogIndex().longValueExact(),
            log.getBlockHash());
    boolean newlyCanonical =
        existing.isEmpty() || ((Number) existing.get(0).get("canonical_flag")).intValue() == 0;
    var f = event.values();
    String recipient = null;
    for (String field :
        List.of(
            "recipient",
            "user",
            "worker",
            "voter",
            "publisher",
            "proposer",
            "delegator",
            "to",
            "dst",
            "src",
            "funder")) {
      if (f.get(field) != null && f.get(field).toString().matches("0x[0-9a-fA-F]{40}")) {
        recipient = Values.address(f.get(field).toString());
        break;
      }
    }
    if (existing.isEmpty())
      db.update(
          "INSERT INTO"
              + " chain_event(id,network_key,block_number,block_hash,block_time,tx_hash,tx_index,log_index,contract_address,contract_name,event_name,actor,recipient,chain_task_id,proposal_id,payload,canonical_flag)"
              + " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)",
          UUID.randomUUID().toString(),
          network.networkKey,
          header.number(),
          header.hash(),
          header.timestamp(),
          tx.hash(),
          log.getTransactionIndex().longValueExact(),
          log.getLogIndex().longValueExact(),
          Values.address(log.getAddress()),
          event.contract(),
          event.name(),
          tx.from(),
          recipient,
          f.get("taskId"),
          f.get("proposalId"),
          values.json(f));
    else db.update("UPDATE chain_event SET canonical_flag=1 WHERE id=?", existing.get(0).get("id"));
    var txRows =
        db.queryForList(
            "SELECT id FROM chain_transaction WHERE network_key=? AND tx_hash=? AND block_hash=?",
            network.networkKey,
            tx.hash(),
            header.hash());
    if (txRows.isEmpty())
      db.update(
          "INSERT INTO"
              + " chain_transaction(id,network_key,tx_hash,block_number,block_hash,block_time,from_address,to_address,canonical_flag)"
              + " VALUES(?,?,?,?,?,?,?,?,1)",
          UUID.randomUUID().toString(),
          network.networkKey,
          tx.hash(),
          header.number(),
          header.hash(),
          header.timestamp(),
          tx.from(),
          tx.to());
    else
      db.update(
          "UPDATE chain_transaction SET canonical_flag=1 WHERE id=?", txRows.get(0).get("id"));
    return newlyCanonical;
  }

  private void pair(Map<String, Object> f, long number) {
    String address = Values.address(f.get("pair").toString());
    if (db.queryForObject(
            "SELECT COUNT(*) FROM chain_pair WHERE network_key=? AND address=?",
            Long.class,
            network.networkKey,
            address)
        == 0)
      db.update(
          "INSERT INTO chain_pair(network_key,address,token0,token1,creation_block)"
              + " VALUES(?,?,?,?,?)",
          network.networkKey,
          address,
          f.get("token0"),
          f.get("token1"),
          number);
  }

  private void taskEvent(String event, Map<String, Object> f, long block) {
    String id = f.get("taskId").toString();
    var rows =
        db.queryForList(
            "SELECT payload FROM chain_task WHERE network_key=? AND chain_task_id=?",
            network.networkKey,
            id);
    Map<String, Object> p;
    if (event.equals("TaskCreated"))
      p =
          Values.fields(
              "chainTaskId",
              id,
              "publisher",
              f.get("publisher"),
              "metadataId",
              f.get("metadataId"),
              "worker",
              null,
              "status",
              "Open",
              "bountyAmount",
              f.get("bounty"),
              "deadline",
              f.get("deadline"),
              "reviewEndsAt",
              "0",
              "resultHash",
              null,
              "evidenceHash",
              null,
              "workerBps",
              null,
              "workerAmount",
              "0",
              "publisherRefund",
              "0");
    else {
      if (rows.isEmpty())
        throw new IllegalStateException("Task event has no preceding creation event");
      p = values.map((String) rows.get(0).get("payload"));
      switch (event) {
        case "TaskClaimed" ->
            p.putAll(Values.fields("worker", f.get("worker"), "status", "Claimed"));
        case "WorkSubmitted" ->
            p.putAll(
                Values.fields(
                    "worker",
                    f.get("worker"),
                    "status",
                    "Submitted",
                    "resultHash",
                    f.get("resultHash"),
                    "reviewEndsAt",
                    f.get("reviewEndsAt")));
        case "DisputeOpened" ->
            p.putAll(Values.fields("status", "Disputed", "evidenceHash", f.get("evidenceHash")));
        case "TaskCompleted" ->
            p.putAll(Values.fields("status", "Completed", "workerAmount", f.get("amount")));
        case "TaskCancelled" ->
            p.putAll(Values.fields("status", "Cancelled", "publisherRefund", f.get("refund")));
        case "TaskExpired" ->
            p.putAll(Values.fields("status", "Expired", "publisherRefund", f.get("refund")));
        case "DisputeResolved" ->
            p.putAll(
                Values.fields(
                    "status",
                    "Resolved",
                    "workerBps",
                    f.get("workerBps"),
                    "workerAmount",
                    f.get("workerAmount"),
                    "publisherRefund",
                    f.get("publisherRefund")));
        default -> throw new IllegalStateException("Unexpected escrow event");
      }
    }
    if (rows.isEmpty())
      db.update(
          "INSERT INTO"
              + " chain_task(network_key,chain_task_id,publisher,metadata_id,worker,status,last_block,payload)"
              + " VALUES(?,?,?,?,?,?,?,?)",
          network.networkKey,
          id,
          p.get("publisher"),
          p.get("metadataId"),
          p.get("worker"),
          p.get("status"),
          block,
          values.json(p));
    else
      db.update(
          "UPDATE chain_task SET worker=?,status=?,last_block=?,payload=? WHERE network_key=? AND"
              + " chain_task_id=?",
          p.get("worker"),
          p.get("status"),
          block,
          values.json(p),
          network.networkKey,
          id);
  }

  private void bridge(String id) {
    var r =
        db.queryForMap(
            "SELECT payload,last_block FROM chain_task WHERE network_key=? AND chain_task_id=?",
            network.networkKey,
            id);
    projection.applyIndexed(
        values.map((String) r.get("payload")), ((Number) r.get("last_block")).longValue(), null);
  }

  private void rewind(long confirmed) {
    long common = network.deploymentBlock() - 1;
    for (var a :
        db.queryForList(
            "SELECT block_number,block_hash FROM chain_sync_anchor WHERE network_key=? AND"
                + " block_number<=? ORDER BY block_number DESC",
            network.networkKey,
            confirmed)) {
      long number = ((Number) a.get("block_number")).longValue();
      if (rpc.header(number).hash().equals(a.get("block_hash"))) {
        common = number;
        break;
      }
    }
    db.update(
        "UPDATE chain_event SET canonical_flag=0 WHERE network_key=? AND block_number>?",
        network.networkKey,
        common);
    db.update(
        "UPDATE chain_transaction SET canonical_flag=0 WHERE network_key=? AND block_number>?",
        network.networkKey,
        common);
    db.update(
        "DELETE FROM chain_sync_anchor WHERE network_key=? AND block_number>?",
        network.networkKey,
        common);
    db.update(
        "DELETE FROM chain_pair WHERE network_key=? AND creation_block>?",
        network.networkKey,
        common);
    projection.invalidateAfter(common);
    for (var tx :
        db.queryForList(
            "SELECT id,block_number FROM task_transaction WHERE network_key=? AND status IN"
                + " ('CONFIRMED','FAILED') AND block_number IS NOT NULL",
            network.networkKey))
      if (Long.parseLong(tx.get("block_number").toString()) > common)
        db.update(
            "UPDATE task_transaction SET status='REORGED',failure_reason='CHAIN_REORGANIZATION'"
                + " WHERE id=?",
            tx.get("id"));
    db.update("DELETE FROM chain_task WHERE network_key=?", network.networkKey);
    for (var e :
        db.queryForList(
            "SELECT event_name,payload,block_number FROM chain_event WHERE network_key=? AND"
                + " canonical_flag=1 AND contract_name='BountyEscrow' ORDER BY"
                + " block_number,tx_index,log_index",
            network.networkKey))
      taskEvent(
          (String) e.get("event_name"),
          values.map((String) e.get("payload")),
          ((Number) e.get("block_number")).longValue());
    for (var t :
        db.queryForList(
            "SELECT chain_task_id FROM chain_task WHERE network_key=?", network.networkKey))
      bridge((String) t.get("chain_task_id"));
    String hash = common >= network.deploymentBlock() ? rpc.header(common).hash() : null;
    db.update(
        "UPDATE chain_sync_state SET next_block=?,last_block=?,last_hash=?,updated_at=? WHERE"
            + " network_key=?",
        common + 1,
        hash == null ? null : common,
        hash,
        Instant.now().toString(),
        network.networkKey);
  }
}
