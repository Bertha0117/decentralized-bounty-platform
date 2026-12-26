package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import java.math.BigInteger;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Shared writer for confirmed read-through and indexed task projections. Call inside a transaction.
 */
@Service
public class TaskProjection {
  private final JdbcTemplate db;
  private final Values values;
  private final NetworkConfig network;

  public TaskProjection(JdbcTemplate db, Values values, NetworkConfig network) {
    this.db = db;
    this.values = values;
    this.network = network;
  }

  private String nonzero(String hash) {
    return hash == null || hash.matches("0x0{64}") ? null : hash;
  }

  public void apply(String id, EscrowGateway.Observation o) {
    var rows =
        db.queryForList(
            "SELECT * FROM task_info WHERE id=? AND network_key=? FOR UPDATE",
            id,
            network.networkKey);
    if (rows.isEmpty()) return;
    var r = rows.get(0);
    var p = values.map((String) r.get("payload"));
    if (p.get("lastSyncedBlock") != null
        && new BigInteger(p.get("lastSyncedBlock").toString())
                .compareTo(new BigInteger(o.blockNumber()))
            > 0
        && !"REORGED".equals(p.get("syncStatus"))) return;
    boolean ever = ((Number) r.get("ever_published")).intValue() != 0;
    if (!o.status().equals("Missing")) {
      p.putAll(
          Values.fields(
              "chainTaskId",
              o.taskId(),
              "worker",
              o.worker(),
              "chainStatus",
              o.status(),
              "recordStatus",
              "PUBLISHED",
              "syncStatus",
              "CONFIRMED",
              "bountyAmount",
              o.bounty(),
              "deadline",
              o.deadline(),
              "reviewEndsAt",
              o.reviewEndsAt() == 0 ? null : o.reviewEndsAt(),
              "resultHash",
              nonzero(o.resultHash()),
              "evidenceHash",
              nonzero(o.evidenceHash())));
      ever = true;
    } else if (ever) {
      p.putAll(
          Values.fields(
              "chainTaskId",
              null,
              "worker",
              null,
              "chainStatus",
              "Missing",
              "recordStatus",
              "DRAFT",
              "syncStatus",
              "REORGED",
              "reviewEndsAt",
              null,
              "resultHash",
              null,
              "evidenceHash",
              null));
    }
    p.put("lastSyncedBlock", o.blockNumber());
    p.put("updatedAt", Instant.now().toString());
    db.update(
        "UPDATE task_info SET"
            + " chain_task_id=?,worker=?,record_status=?,chain_status=?,sync_status=?,ever_published=?,payload=?,updated_at=?"
            + " WHERE id=?",
        p.get("chainTaskId"),
        p.get("worker"),
        p.get("recordStatus"),
        p.get("chainStatus"),
        p.get("syncStatus"),
        ever ? 1 : 0,
        values.json(p),
        p.get("updatedAt"),
        id);
    for (var s :
        db.queryForList(
            "SELECT id,kind,digest,confirmation_status FROM task_snapshot WHERE task_id=?", id)) {
      String expected = s.get("kind").equals("SUBMISSION") ? o.resultHash() : o.evidenceHash();
      String status =
          Objects.equals(s.get("digest"), expected)
              ? "CONFIRMED"
              : s.get("confirmation_status").equals("CONFIRMED")
                  ? "REORGED"
                  : (String) s.get("confirmation_status");
      db.update("UPDATE task_snapshot SET confirmation_status=? WHERE id=?", status, s.get("id"));
    }
  }

  public void applyIndexed(Map<String, Object> p, long block, String blockHash) {
    var rows =
        db.queryForList(
            "SELECT id FROM task_info WHERE network_key=? AND publisher=? AND metadata_id=?",
            network.networkKey,
            p.get("publisher"),
            p.get("metadataId"));
    if (rows.isEmpty()) return;
    apply(
        (String) rows.get(0).get("id"),
        new EscrowGateway.Observation(
            p.get("chainTaskId").toString(),
            p.get("publisher").toString(),
            (String) p.get("worker"),
            p.get("status").toString(),
            p.get("bountyAmount").toString(),
            Long.parseLong(p.get("deadline").toString()),
            Long.parseLong(p.getOrDefault("reviewEndsAt", "0").toString()),
            (String) p.get("resultHash"),
            (String) p.get("evidenceHash"),
            Long.toString(block),
            0,
            blockHash));
  }

  public void invalidateAfter(long block) {
    for (var r :
        db.queryForList(
            "SELECT id,payload FROM task_info WHERE network_key=? FOR UPDATE",
            network.networkKey)) {
      var p = values.map((String) r.get("payload"));
      if (p.get("lastSyncedBlock") == null
          || new BigInteger(p.get("lastSyncedBlock").toString())
                  .compareTo(BigInteger.valueOf(block))
              <= 0) continue;
      p.putAll(
          Values.fields(
              "syncStatus",
              "REORGED",
              "chainStatus",
              null,
              "worker",
              null,
              "chainTaskId",
              null,
              "recordStatus",
              "DRAFT",
              "lastSyncedBlock",
              Long.toString(block),
              "reviewEndsAt",
              null,
              "resultHash",
              null,
              "evidenceHash",
              null));
      db.update(
          "UPDATE task_info SET"
              + " worker=NULL,chain_task_id=NULL,record_status='DRAFT',chain_status=NULL,sync_status='REORGED',payload=?"
              + " WHERE id=?",
          values.json(p),
          r.get("id"));
      db.update(
          "UPDATE task_snapshot SET confirmation_status='REORGED' WHERE task_id=? AND"
              + " confirmation_status='CONFIRMED'",
          r.get("id"));
    }
  }
}
