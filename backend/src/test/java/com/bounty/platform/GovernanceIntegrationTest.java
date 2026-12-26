package com.bounty.platform;

import static com.bounty.platform.ChainFixtures.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.bounty.platform.governance.GovernanceService;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.web3j.abi.*;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;
import org.web3j.crypto.Hash;

@SpringBootTest(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:governance;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
      "spring.datasource.username=sa",
      "spring.datasource.password=",
      "app.jwt-secret=test-only-secret-which-has-more-than-thirty-two-bytes",
      "app.storage=./target/governance-uploads",
      "app.rpc-enabled=false",
      "app.sync.enabled=false"
    })
@AutoConfigureMockMvc
class GovernanceIntegrationTest {
  @Autowired JdbcTemplate db;
  @Autowired NetworkConfig network;
  @Autowired Values values;
  @Autowired GovernanceService service;
  @Autowired MockMvc mvc;
  @MockitoBean ChainClient rpc;
  final String description = "仲裁说明\n保留末尾空格 ";

  @BeforeEach
  void setup() {
    db.update("DELETE FROM chain_event");
    db.update("DELETE FROM chain_sync_state");
    String call =
        FunctionEncoder.encode(
            new Function("resolveDispute", List.of(new Uint256(42), new Uint16(6000)), List.of()));
    var p =
        Values.fields(
            "proposalId",
            "999",
            "proposer",
            PUBLISHER,
            "targets",
            List.of(network.escrow),
            "values",
            List.of("0"),
            "signatures",
            List.of(""),
            "calldatas",
            List.of(call),
            "voteStart",
            "10",
            "voteEnd",
            "40",
            "description",
            description);
    insert("ProposalCreated", p, 0);
    when(rpc.head()).thenReturn(100L);
    when(rpc.header(99)).thenReturn(new ChainClient.Header(99, hash(99), 1700000000));
    when(rpc.call(anyString(), any(Function.class), eq(99L)))
        .thenAnswer(
            i -> {
              Function f = i.getArgument(1);
              return switch (f.getName()) {
                case "state" -> List.of(new Uint256(4));
                case "proposalSnapshot" -> List.of(new Uint256(10));
                case "proposalDeadline" -> List.of(new Uint256(40));
                case "proposalVotes" -> List.of(new Uint256(0), new Uint256(5000), new Uint256(0));
                case "quorum" -> List.of(new Uint256(4000));
                default -> throw new IllegalStateException(f.getName());
              };
            });
  }

  void insert(String event, Map<String, Object> payload, int index) {
    db.update(
        "INSERT INTO"
            + " chain_event(id,network_key,block_number,block_hash,block_time,tx_hash,tx_index,log_index,contract_address,contract_name,event_name,actor,recipient,proposal_id,payload,canonical_flag)"
            + " VALUES(?,?,50,?,1700000000,?,0,?,?,'BountyGovernor',?,?,?,'999',?,1)",
        UUID.randomUUID().toString(),
        network.networkKey,
        hash(50),
        hash(50 + index),
        index,
        network.address("BountyGovernor"),
        event,
        PUBLISHER,
        PUBLISHER,
        values.json(payload));
  }

  @Test
  void proposalPreservesExecutionArgumentsAndExactDescriptionHash() {
    var p = service.detail("999");
    assertEquals(Hash.sha3String(description), p.get("descriptionHash"));
    assertEquals("Succeeded", p.get("state"));
    assertEquals("5000", p.get("forVotes"));
    assertEquals("4000", p.get("quorum"));
    assertEquals("42", ((Map<?, ?>) p.get("dispute")).get("chainTaskId"));
    assertEquals(6000, ((Map<?, ?>) p.get("dispute")).get("workerBps"));
  }

  @Test
  void futureSnapshotDoesNotRequestHistoricalSupply() {
    when(rpc.call(
            anyString(), argThat((Function f) -> f.getName().equals("proposalSnapshot")), eq(99L)))
        .thenReturn(List.of(new Uint256(100)));
    assertNull(service.detail("999").get("quorum"));
    verify(rpc, never())
        .call(anyString(), argThat((Function f) -> f.getName().equals("quorum")), anyLong());
  }

  @Test
  void canonicalEventsDetermineCachedExecutionStateAndVotes() throws Exception {
    insert("ProposalExecuted", Values.fields("proposalId", "999"), 1);
    insert(
        "VoteCast",
        Values.fields(
            "proposalId",
            "999",
            "voter",
            PUBLISHER,
            "support",
            "1",
            "weight",
            "5000",
            "reason",
            "支持"),
        2);
    assertEquals("Executed", service.cached("999").get("cachedState"));
    mvc.perform(get("/api/dao/proposals").param("proposer", PUBLISHER))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1));
    mvc.perform(get("/api/dao/proposals/999/votes"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1));
    db.update("UPDATE chain_event SET canonical_flag=0 WHERE event_name='VoteCast'");
    mvc.perform(get("/api/dao/proposals/999/votes")).andExpect(jsonPath("$.data.total").value(0));
  }

  @Test
  void unknownProposalsAndPrivateVotingPowerAreGuarded() throws Exception {
    mvc.perform(get("/api/dao/proposals/1000")).andExpect(status().isNotFound());
    mvc.perform(get("/api/dao/voting-power")).andExpect(status().isUnauthorized());
  }
}
