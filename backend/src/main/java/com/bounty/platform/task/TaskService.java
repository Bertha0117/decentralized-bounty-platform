package com.bounty.platform.task;

import com.bounty.platform.api.Requests.*;
import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.bounty.platform.file.FileService;
import java.net.URI;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TaskService {
  private final JdbcTemplate db;
  private final Values values;
  private final NetworkConfig network;
  private final FileService files;
  private final EscrowGateway chain;
  private final TaskProjection projection;
  private final TransactionReconciler reconciler;

  public TaskService(
      JdbcTemplate db,
      Values values,
      NetworkConfig network,
      FileService files,
      EscrowGateway chain,
      TaskProjection projection,
      TransactionReconciler reconciler) {
    this.db = db;
    this.values = values;
    this.network = network;
    this.files = files;
    this.chain = chain;
    this.projection = projection;
    this.reconciler = reconciler;
  }

  private Map<String, Object> row(String id, boolean lock) {
    var rows =
        db.queryForList(
            "SELECT * FROM task_info WHERE id=? AND network_key=?" + (lock ? " FOR UPDATE" : ""),
            id,
            network.networkKey);
    if (rows.isEmpty()) throw new Problem(404, "TASK_NOT_FOUND", "任务不存在");
    return rows.get(0);
  }

  private Map<String, Object> view(Map<String, Object> r) {
    return values.map((String) r.get("payload"));
  }

  private void owner(Map<String, Object> r, String user) {
    if (user == null || !user.equals(r.get("publisher"))) throw Problem.forbidden();
  }

  private void participant(Map<String, Object> r, String user) {
    if (user == null || (!user.equals(r.get("publisher")) && !user.equals(r.get("worker"))))
      throw Problem.forbidden();
  }

  private void validate(
      String category, String amount, long deadline, List<String> ids, String user) {
    if (!List.of("DEVELOPMENT", "DESIGN", "WRITING", "OTHER").contains(category))
      throw Problem.bad("任务分类错误");
    if (Values.uint(amount, 256).signum() == 0) throw Problem.bad("赏金必须大于0");
    if (deadline <= Instant.now().getEpochSecond()) throw Problem.bad("截止时间必须为未来Unix秒");
    files.manifest(ids, user);
  }

  private void save(Map<String, Object> p, boolean ever) {
    p.put("updatedAt", Instant.now().toString());
    db.update(
        "UPDATE task_info SET"
            + " chain_task_id=?,worker=?,title=?,category=?,record_status=?,chain_status=?,sync_status=?,version=?,ever_published=?,payload=?,updated_at=?"
            + " WHERE id=?",
        p.get("chainTaskId"),
        p.get("worker"),
        p.get("title"),
        p.get("category"),
        p.get("recordStatus"),
        p.get("chainStatus"),
        p.get("syncStatus"),
        p.get("version"),
        ever ? 1 : 0,
        values.json(p),
        p.get("updatedAt"),
        p.get("id"));
  }

  @Transactional
  public Map<String, Object> create(String user, TaskWrite input) {
    if (!network.chainId.equals(input.chainId())
        || !network.escrow.equals(Values.address(input.escrowAddress())))
      throw new Problem(400, "CHAIN_MISMATCH", "任务网络或合约与当前部署不一致");
    validate(input.category(), input.bountyAmount(), input.deadline(), input.attachmentIds(), user);
    String id = UUID.randomUUID().toString(),
        metadata = Values.randomHash(),
        now = Instant.now().toString();
    var p =
        Values.fields(
            "id",
            id,
            "networkKey",
            network.networkKey,
            "chainId",
            network.chainId,
            "escrowAddress",
            network.escrow,
            "chainTaskId",
            null,
            "metadataId",
            metadata,
            "publisher",
            user,
            "worker",
            null,
            "title",
            input.title(),
            "description",
            input.description(),
            "category",
            input.category(),
            "bountyAmount",
            input.bountyAmount(),
            "deadline",
            input.deadline(),
            "acceptanceCriteria",
            input.acceptanceCriteria(),
            "attachmentIds",
            input.attachmentIds(),
            "recordStatus",
            "DRAFT",
            "chainStatus",
            null,
            "syncStatus",
            "UNSYNCED",
            "reviewEndsAt",
            null,
            "resultHash",
            null,
            "evidenceHash",
            null,
            "version",
            1,
            "lastSyncedBlock",
            null,
            "createdAt",
            now,
            "updatedAt",
            now);
    db.update(
        "INSERT INTO"
            + " task_info(id,network_key,chain_id,escrow_address,metadata_id,publisher,title,category,record_status,sync_status,version,ever_published,payload,created_at,updated_at)"
            + " VALUES(?,?,?,?,?,?,?,?,?,?,1,0,?,?,?)",
        id,
        network.networkKey,
        network.chainId,
        network.escrow,
        metadata,
        user,
        input.title(),
        input.category(),
        "DRAFT",
        "UNSYNCED",
        values.json(p),
        now,
        now);
    files.link(input.attachmentIds(), id, "TASK", id);
    return p;
  }

  private EscrowGateway.Observation refresh(Map<String, Object> r) {
    var observation = chain.inspect((String) r.get("publisher"), (String) r.get("metadata_id"));
    projection.apply((String) r.get("id"), observation);
    return observation;
  }

  @Transactional
  public Map<String, Object> detail(String id, String user) {
    var r = row(id, true);
    if (!r.get("record_status").equals("PUBLISHED")) owner(r, user);
    try {
      refresh(r);
    } catch (Problem e) {
      if (e.status != 503) throw e;
    }
    var current = row(id, false);
    if (!current.get("record_status").equals("PUBLISHED")) owner(current, user);
    return view(current);
  }

  @Transactional
  public Map<String, Object> update(String id, String user, TaskUpdate in) {
    var r = row(id, true);
    owner(r, user);
    var original = view(r);
    if (((Number) r.get("version")).intValue() != in.version())
      throw new Problem(409, "VERSION_CONFLICT", "草稿版本已变化");
    if (((Number) r.get("ever_published")).intValue() != 0
        || !r.get("record_status").equals("DRAFT")
        || db.queryForObject(
                "SELECT COUNT(*) FROM task_transaction WHERE task_id=? AND action='CREATE' AND"
                    + " status IN ('PENDING','CONFIRMED','REORGED')",
                Long.class,
                id)
            > 0) throw new Problem(409, "TASK_NOT_EDITABLE", "任务已进入发布流程");
    var observation = chain.inspect(user, (String) r.get("metadata_id"));
    if (!observation.status().equals("Missing"))
      throw new Problem(409, "TASK_NOT_EDITABLE", "任务已在链上发布，请刷新");
    validate(in.category(), in.bountyAmount(), in.deadline(), in.attachmentIds(), user);
    original.putAll(
        Values.fields(
            "title",
            in.title(),
            "description",
            in.description(),
            "category",
            in.category(),
            "bountyAmount",
            in.bountyAmount(),
            "deadline",
            in.deadline(),
            "acceptanceCriteria",
            in.acceptanceCriteria(),
            "attachmentIds",
            in.attachmentIds(),
            "version",
            in.version() + 1));
    save(original, false);
    db.update("DELETE FROM file_link WHERE task_id=? AND kind='TASK'", id);
    files.link(in.attachmentIds(), id, "TASK", id);
    return original;
  }

  public Map<String, Object> list(String user, Map<String, String> query) {
    int page = number(query.getOrDefault("page", "1")),
        size = number(query.getOrDefault("pageSize", "20"));
    if (page < 1 || size < 1 || size > 100 || page > 1000000) throw Problem.bad("分页参数错误");
    String scope = query.getOrDefault("scope", "PUBLIC");
    if (!List.of("PUBLIC", "MINE").contains(scope)) throw Problem.bad("scope错误");
    List<Object> args = new ArrayList<>();
    StringBuilder sql = new StringBuilder(" FROM task_info WHERE network_key=?");
    args.add(network.networkKey);
    if (scope.equals("MINE")) {
      if (user == null) throw new Problem(401, "UNAUTHORIZED", "请先登录");
      sql.append(" AND (publisher=? OR worker=?)");
      args.add(user);
      args.add(user);
    } else sql.append(" AND record_status='PUBLISHED'");
    for (String key : List.of("category", "chainStatus", "recordStatus", "publisher", "worker")) {
      String value = query.get(key);
      if (value != null) {
        if (key.equals("publisher") || key.equals("worker")) value = Values.address(value);
        String column =
            switch (key) {
              case "chainStatus" -> "chain_status";
              case "recordStatus" -> "record_status";
              default -> key;
            };
        sql.append(" AND ").append(column).append("=?");
        args.add(value);
      }
    }
    String keyword = query.get("keyword");
    if (keyword != null && !keyword.isBlank()) {
      if (keyword.length() > 100) throw Problem.bad("关键词过长");
      sql.append(" AND title LIKE ? ESCAPE '!'");
      args.add("%" + keyword.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%");
    }
    long total = db.queryForObject("SELECT COUNT(*)" + sql, Long.class, args.toArray());
    var pageArgs = new ArrayList<>(args);
    pageArgs.add(size);
    pageArgs.add((page - 1) * size);
    var items =
        db
            .queryForList(
                "SELECT *" + sql + " ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",
                pageArgs.toArray())
            .stream()
            .map(this::view)
            .toList();
    return Values.fields("items", items, "page", page, "pageSize", size, "total", total);
  }

  private int number(String n) {
    try {
      return Integer.parseInt(n);
    } catch (Exception e) {
      throw Problem.bad("分页参数错误");
    }
  }

  @Transactional
  public Map<String, Object> snapshot(
      String id, String user, String kind, String text, String url, List<String> ids) {
    var r = row(id, true);
    var observation = refresh(r);
    r = row(id, false);
    if (kind.equals("SUBMISSION")) {
      if (!user.equals(r.get("worker"))) throw Problem.forbidden();
      if (!observation.status().equals("Claimed")
          || observation.blockTime() >= observation.deadline())
        throw new Problem(409, "STATE_CONFLICT", "任务尚未领取或已过截止时间");
    } else {
      participant(r, user);
      if (!observation.status().equals("Submitted")
          || observation.blockTime() >= observation.reviewEndsAt())
        throw new Problem(409, "STATE_CONFLICT", "任务不在可争议审核期内");
    }
    if (url != null) {
      try {
        var uri = URI.create(url);
        if (!List.of("http", "https").contains(uri.getScheme())
            || uri.getHost() == null
            || uri.getUserInfo() != null) throw new IllegalArgumentException();
      } catch (Exception e) {
        throw Problem.bad("成果链接必须为HTTP或HTTPS网址");
      }
    }
    var fileManifest = files.manifest(ids, user);
    var canonical =
        Values.fields(
            "schemaVersion",
            1,
            "networkKey",
            network.networkKey,
            "taskId",
            id,
            "author",
            user,
            "kind",
            kind,
            "text",
            text,
            "repositoryUrl",
            url,
            "files",
            fileManifest);
    String json = values.json(canonical),
        digest = values.digestJson(json),
        snapshotId = UUID.randomUUID().toString(),
        now = Instant.now().toString();
    var p =
        Values.fields(
            "id",
            snapshotId,
            "taskId",
            id,
            "author",
            user,
            "fileIds",
            ids,
            "hashAlgorithm",
            "SHA-256",
            "canonicalJson",
            json,
            "confirmationStatus",
            "OFFCHAIN_ONLY",
            "txHash",
            null,
            "createdAt",
            now);
    if (kind.equals("SUBMISSION")) {
      p.put("description", text);
      p.put("repositoryUrl", url);
      p.put("resultHash", digest);
    } else {
      p.put("reason", text);
      p.put("evidenceHash", digest);
    }
    db.update(
        "INSERT INTO"
            + " task_snapshot(id,task_id,kind,author,digest,payload,confirmation_status,created_at)"
            + " VALUES(?,?,?,?,?,?,?,?)",
        snapshotId,
        id,
        kind,
        user,
        digest,
        values.json(p),
        "OFFCHAIN_ONLY",
        now);
    files.link(ids, id, kind, snapshotId);
    return p;
  }

  @Transactional
  public List<Map<String, Object>> snapshots(String id, String user, String kind) {
    var r = row(id, true);
    refresh(r);
    participant(row(id, false), user);
    return db
        .queryForList(
            "SELECT * FROM task_snapshot WHERE task_id=? AND kind=? ORDER BY created_at DESC,id"
                + " DESC",
            id,
            kind)
        .stream()
        .map(
            s -> {
              var p = values.map((String) s.get("payload"));
              p.put("confirmationStatus", s.get("confirmation_status"));
              p.put("txHash", s.get("tx_hash"));
              return p;
            })
        .toList();
  }

  @Transactional
  public Map<String, Object> register(String id, String user, Transaction input) {
    String hash = Values.hash(input.txHash());
    String action = input.action();
    if (!List.of(
            "CREATE",
            "CLAIM",
            "SUBMIT",
            "APPROVE",
            "CLAIM_AFTER_REVIEW",
            "CANCEL",
            "REFUND_EXPIRED",
            "OPEN_DISPUTE")
        .contains(action)) throw Problem.bad("交易action错误");
    var r = row(id, true);
    var existing =
        db.queryForList(
            "SELECT * FROM task_transaction WHERE network_key=? AND tx_hash=?",
            network.networkKey,
            hash);
    if (!existing.isEmpty()) {
      var e = existing.get(0);
      if (!id.equals(e.get("task_id"))
          || !action.equals(e.get("action"))
          || !Objects.equals(input.snapshotId(), e.get("snapshot_id"))
          || !user.equals(e.get("registered_by")))
        throw new Problem(409, "TX_CONFLICT", "交易已绑定其他记录");
      return transactionView(e);
    }
    if (List.of("CREATE", "APPROVE", "CANCEL").contains(action)) owner(r, user);
    else if (List.of("SUBMIT", "CLAIM_AFTER_REVIEW").contains(action)) {
      refresh(r);
      r = row(id, false);
      if (!user.equals(r.get("worker"))) throw Problem.forbidden();
    } else if (action.equals("OPEN_DISPUTE")) {
      refresh(r);
      r = row(id, false);
      participant(r, user);
    } else if (action.equals("CLAIM") && user.equals(r.get("publisher"))) throw Problem.forbidden();
    boolean needs = action.equals("SUBMIT") || action.equals("OPEN_DISPUTE");
    if (needs) {
      if (input.snapshotId() == null) throw Problem.bad("该操作必须传snapshotId");
      var ss =
          db.queryForList(
              "SELECT * FROM task_snapshot WHERE id=? AND task_id=? AND author=? AND kind=?",
              input.snapshotId(),
              id,
              user,
              action.equals("SUBMIT") ? "SUBMISSION" : "EVIDENCE");
      if (ss.isEmpty()) throw Problem.bad("快照与操作不匹配");
    } else if (input.snapshotId() != null) throw Problem.bad("该操作不接受snapshotId");
    String expectedDigest = null;
    if (needs)
      expectedDigest =
          db.queryForObject(
              "SELECT digest FROM task_snapshot WHERE id=?", String.class, input.snapshotId());
    String expectedInput = TaskCalls.encode(action, view(r), expectedDigest);
    String txId = UUID.randomUUID().toString(), now = Instant.now().toString();
    db.update(
        "INSERT INTO"
            + " task_transaction(id,network_key,task_id,action,tx_hash,snapshot_id,registered_by,status,created_at)"
            + " VALUES(?,?,?,?,?,?,?,'PENDING',?)",
        txId,
        network.networkKey,
        id,
        action,
        hash,
        input.snapshotId(),
        user,
        now);
    db.update("UPDATE task_transaction SET expected_input=? WHERE id=?", expectedInput, txId);
    if (needs)
      db.update(
          "UPDATE task_snapshot SET confirmation_status='PENDING',tx_hash=? WHERE id=? AND"
              + " confirmation_status<>'CONFIRMED'",
          hash,
          input.snapshotId());
    var p = view(r);
    p.put("syncStatus", "PENDING");
    save(p, ((Number) r.get("ever_published")).intValue() != 0);
    return transactionView(db.queryForMap("SELECT * FROM task_transaction WHERE id=?", txId));
  }

  public Map<String, Object> transaction(String id, String user, String txHash) {
    var r = row(id, false);
    var rows =
        db.queryForList(
            "SELECT * FROM task_transaction WHERE task_id=? AND network_key=? AND tx_hash=?",
            id,
            network.networkKey,
            Values.hash(txHash));
    if (rows.isEmpty()) throw new Problem(404, "TRANSACTION_NOT_FOUND", "交易登记不存在");
    var tx = rows.get(0);
    if (!user.equals(tx.get("registered_by"))) participant(r, user);
    reconciler.refresh((String) tx.get("id"));
    return transactionView(
        db.queryForMap("SELECT * FROM task_transaction WHERE id=?", tx.get("id")));
  }

  private Map<String, Object> transactionView(Map<String, Object> r) {
    return Values.fields(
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
        "confirmations",
        r.get("confirmations"),
        "failureReason",
        r.get("failure_reason"),
        "createdAt",
        r.get("created_at"));
  }
}
