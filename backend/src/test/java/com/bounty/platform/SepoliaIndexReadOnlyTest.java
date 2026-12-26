package com.bounty.platform;

import static org.junit.jupiter.api.Assertions.*;

import com.bounty.platform.blockchain.ChainSyncService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

@EnabledIfEnvironmentVariable(named = "RUN_SEPOLIA_READ_TEST", matches = "true")
@SpringBootTest(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:sepoliaindex;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
      "spring.datasource.username=sa",
      "spring.datasource.password=",
      "app.jwt-secret=test-only-secret-which-has-more-than-thirty-two-bytes",
      "app.storage=./target/sepolia-index-uploads",
      "app.rpc-enabled=true",
      "app.sync.enabled=false",
      "app.sync.batch-size=500"
    })
class SepoliaIndexReadOnlyTest {
  @Autowired ChainSyncService sync;
  @Autowired JdbcTemplate db;
  @Autowired com.bounty.platform.blockchain.ContractReadService reads;
  @Autowired com.bounty.platform.governance.GovernanceService governance;

  @Test
  void replaysDeploymentAndVerifiedHistoricalFlowsWithoutSendingTransactions() {
    sync.syncOnce();
    assertEquals(
        "Completed",
        db.queryForObject("SELECT status FROM chain_task WHERE chain_task_id='1'", String.class));
    assertEquals(
        "Resolved",
        db.queryForObject("SELECT status FROM chain_task WHERE chain_task_id='2'", String.class));
    assertTrue(
        db.queryForObject(
                "SELECT COUNT(*) FROM chain_event WHERE event_name='ProposalCreated'",
                Integer.class)
            > 0);
    assertTrue(
        db.queryForObject("SELECT COUNT(*) FROM chain_event WHERE event_name='Mint'", Integer.class)
            > 0);
    assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM task_info", Integer.class));
    String proposal =
        db.queryForObject(
            "SELECT proposal_id FROM chain_event WHERE event_name='ProposalCreated' LIMIT 1",
            String.class);
    assertEquals("Executed", governance.detail(proposal).get("state"));
    assertNotNull(reads.pool(null).get("reserve0"));
    String publisher =
        db.queryForObject("SELECT publisher FROM chain_task WHERE chain_task_id='1'", String.class);
    assertNotNull(reads.staking(publisher).get("earned"));
    assertEquals(3, ((java.util.List<?>) reads.assets(publisher).get("tokens")).size());
  }
}
