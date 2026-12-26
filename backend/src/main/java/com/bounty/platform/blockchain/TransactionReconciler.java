package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class TransactionReconciler {
  private final JdbcTemplate db;
  private final Values values;
  private final NetworkConfig network;
  private final TransactionVerifier verifier;
  private final TaskProjection projection;
  private final EscrowGateway escrow;
  private final TransactionTemplate transaction;

  public TransactionReconciler(
      JdbcTemplate db,
      Values values,
      NetworkConfig network,
      TransactionVerifier verifier,
      TaskProjection projection,
      EscrowGateway escrow,
      PlatformTransactionManager manager) {
    this.db = db;
    this.values = values;
    this.network = network;
    this.verifier = verifier;
    this.projection = projection;
    this.escrow = escrow;
    transaction = new TransactionTemplate(manager);
  }

  public void refresh(String id) {
    try {
      transaction.executeWithoutResult(
          status -> {
            var initial =
                db.queryForList(
                    "SELECT task_id FROM task_transaction WHERE id=? AND network_key=?",
                    id,
                    network.networkKey);
            if (initial.isEmpty()) return;
            var taskRows =
                db.queryForList(
                    "SELECT * FROM task_info WHERE id=? FOR UPDATE", initial.get(0).get("task_id"));
            if (taskRows.isEmpty()) return;
            var task = taskRows.get(0);
            var rows = db.queryForList("SELECT * FROM task_transaction WHERE id=? FOR UPDATE", id);
            if (rows.isEmpty()) return;
            var tx = rows.get(0);
            if ("FAILED".equals(tx.get("status"))) return;
            var p = values.map((String) task.get("payload"));
            String digest = null;
            if (tx.get("snapshot_id") != null) {
              var ss =
                  db.queryForList(
                      "SELECT digest FROM task_snapshot WHERE id=? AND task_id=?",
                      tx.get("snapshot_id"),
                      task.get("id"));
              if (ss.isEmpty()) throw new IllegalStateException("Missing immutable snapshot");
              digest = (String) ss.get(0).get("digest");
            }
            String input = (String) tx.get("expected_input");
            if (input == null) {
              input = TaskCalls.encode((String) tx.get("action"), p, digest);
              db.update("UPDATE task_transaction SET expected_input=? WHERE id=?", input, id);
            }
            var result =
                verifier.verify(
                    new TransactionVerifier.Candidate(
                        network.networkKey,
                        network.chainId,
                        network.escrow,
                        (String) task.get("publisher"),
                        (String) task.get("metadata_id"),
                        (String) p.get("chainTaskId"),
                        (String) tx.get("registered_by"),
                        (String) tx.get("action"),
                        (String) tx.get("tx_hash"),
                        digest,
                        input));
            String next = result.status().name();
            if ("CONFIRMED".equals(tx.get("status")) && next.equals("PENDING")) next = "REORGED";
            db.update(
                "UPDATE task_transaction SET"
                    + " status=?,block_number=?,block_hash=?,confirmations=?,failure_reason=?,last_checked_at=?"
                    + " WHERE id=?",
                next,
                result.blockNumber(),
                result.blockHash(),
                result.confirmations(),
                result.failureReason(),
                Instant.now().toString(),
                id);
            if (tx.get("snapshot_id") != null) {
              if (next.equals("CONFIRMED"))
                db.update(
                    "UPDATE task_snapshot SET confirmation_status='CONFIRMED',tx_hash=? WHERE id=?",
                    tx.get("tx_hash"),
                    tx.get("snapshot_id"));
              else
                db.update(
                    "UPDATE task_snapshot SET confirmation_status=?,tx_hash=? WHERE id=? AND"
                        + " confirmation_status<>'CONFIRMED'",
                    next,
                    tx.get("tx_hash"),
                    tx.get("snapshot_id"));
            }
            if (!next.equals("PENDING")) {
              projection.apply(
                  (String) task.get("id"),
                  escrow.inspect((String) task.get("publisher"), (String) task.get("metadata_id")));
            }
            if (next.equals("FAILED")
                && "DRAFT"
                    .equals(
                        db.queryForObject(
                            "SELECT record_status FROM task_info WHERE id=?",
                            String.class,
                            task.get("id")))) {
              Long active =
                  db.queryForObject(
                      "SELECT COUNT(*) FROM task_transaction WHERE task_id=? AND status IN"
                          + " ('PENDING','CONFIRMED','REORGED')",
                      Long.class,
                      task.get("id"));
              if (active == 0) {
                p =
                    values.map(
                        db.queryForObject(
                            "SELECT payload FROM task_info WHERE id=?",
                            String.class,
                            task.get("id")));
                p.put("syncStatus", "FAILED");
                db.update(
                    "UPDATE task_info SET sync_status='FAILED',payload=? WHERE id=?",
                    values.json(p),
                    task.get("id"));
              }
            }
          });
    } catch (Problem e) {
      if (e.status != 503) throw e;
      db.update(
          "UPDATE task_transaction SET last_checked_at=? WHERE id=? AND network_key=?",
          Instant.now().toString(),
          id,
          network.networkKey);
    }
  }

  public void refreshPending(int limit) {
    for (var r :
        db.queryForList(
            "SELECT id FROM task_transaction WHERE network_key=? AND status IN"
                + " ('PENDING','REORGED') ORDER BY created_at,id LIMIT ?",
            network.networkKey,
            limit)) {
      try {
        refresh((String) r.get("id"));
      } catch (RuntimeException e) {
        org.slf4j.LoggerFactory.getLogger(getClass())
            .warn("Transaction reconciliation deferred [{}]", r.get("id"));
      }
    }
  }
}
