package com.bounty.platform.blockchain;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Component;

@Component
@EnableScheduling
@ConditionalOnProperty(name = "app.sync.enabled", havingValue = "true", matchIfMissing = true)
public class ChainWorkers {
  private final ChainSyncService sync;
  private final TransactionReconciler transactions;

  public ChainWorkers(ChainSyncService sync, TransactionReconciler transactions) {
    this.sync = sync;
    this.transactions = transactions;
  }

  @Scheduled(
      initialDelayString = "${app.sync.initial-delay-ms:3000}",
      fixedDelayString = "${app.sync.poll-ms:10000}")
  public void tick() {
    try {
      sync.syncOnce();
    } catch (RuntimeException e) {
      org.slf4j.LoggerFactory.getLogger(getClass())
          .warn("Chain scan deferred; see /api/chain/sync-status");
    }
    transactions.refreshPending(20);
  }
}
