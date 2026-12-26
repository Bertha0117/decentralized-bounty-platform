package com.bounty.platform;

import static com.bounty.platform.ChainFixtures.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.fasterxml.jackson.databind.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:transactionflow;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
      "spring.datasource.username=sa",
      "spring.datasource.password=",
      "app.jwt-secret=test-only-secret-which-has-more-than-thirty-two-bytes",
      "app.storage=./target/transaction-uploads",
      "app.rpc-enabled=false",
      "app.sync.enabled=false"
    })
@AutoConfigureMockMvc
class TransactionFlowIntegrationTest {
  @Autowired JdbcTemplate db;
  @Autowired NetworkConfig network;
  @Autowired Values values;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired JwtEncoder encoder;
  @MockitoBean TransactionVerifier verifier;
  @MockitoBean EscrowGateway gateway;

  @BeforeEach
  void clear() {
    for (String table : List.of("task_transaction", "file_link", "task_snapshot", "task_info"))
      db.update("DELETE FROM " + table);
  }

  String token(String wallet) {
    var now = Instant.now();
    var c =
        JwtClaimsSet.builder()
            .issuer("bounty-backend")
            .subject(wallet)
            .issuedAt(now)
            .expiresAt(now.plusSeconds(3600))
            .claim("chainId", network.chainId)
            .claim("networkKey", network.networkKey)
            .build();
    return encoder
        .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), c))
        .getTokenValue();
  }

  JsonNode create() throws Exception {
    var body =
        Values.fields(
            "chainId",
            network.chainId,
            "escrowAddress",
            network.escrow,
            "title",
            "核验任务",
            "description",
            "说明",
            "category",
            "DEVELOPMENT",
            "bountyAmount",
            "100000000",
            "deadline",
            Instant.now().plusSeconds(3600).getEpochSecond(),
            "acceptanceCriteria",
            "验收",
            "attachmentIds",
            List.of());
    return mapper
        .readTree(
            mvc.perform(
                    post("/api/tasks")
                        .header("Authorization", "Bearer " + token(PUBLISHER))
                        .contentType("application/json")
                        .content(values.json(body)))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString())
        .get("data");
  }

  @Test
  void taskRegistrationBecomesConfirmedAndUpdatesBusinessProjection() throws Exception {
    var task = create();
    String id = task.get("id").asText(), metadata = task.get("metadataId").asText();
    when(verifier.verify(any()))
        .thenReturn(
            new TransactionVerifier.Verification(
                TransactionVerifier.Status.CONFIRMED, "100", hash(100), 3, null));
    when(gateway.inspect(PUBLISHER, metadata))
        .thenReturn(
            new EscrowGateway.Observation(
                "42",
                PUBLISHER,
                null,
                "Open",
                "100000000",
                2000000000L,
                0,
                null,
                null,
                "102",
                1700000000,
                hash(102)));
    mvc.perform(
            post("/api/tasks/" + id + "/transactions")
                .header("Authorization", "Bearer " + token(PUBLISHER))
                .contentType("application/json")
                .content(values.json(Map.of("action", "CREATE", "txHash", hash(1)))))
        .andExpect(status().isAccepted());
    mvc.perform(
            get("/api/tasks/" + id + "/transactions/" + hash(1))
                .header("Authorization", "Bearer " + token(PUBLISHER)))
        .andExpect(jsonPath("$.data.status").value("CONFIRMED"));
    assertEquals(
        "PUBLISHED",
        db.queryForObject("SELECT record_status FROM task_info WHERE id=?", String.class, id));
    assertEquals(
        "42",
        db.queryForObject("SELECT chain_task_id FROM task_info WHERE id=?", String.class, id));
    verify(verifier)
        .verify(
            argThat(
                c ->
                    c.expectedInput() != null
                        && c.expectedInput().startsWith("0x")
                        && c.registeredBy().equals(PUBLISHER)));
  }

  @Test
  void failedReceiptIsTerminalAndUnlocksUnpublishedDraft() throws Exception {
    var task = create();
    String id = task.get("id").asText();
    when(verifier.verify(any()))
        .thenReturn(
            new TransactionVerifier.Verification(
                TransactionVerifier.Status.FAILED, "100", hash(100), 3, "TRANSACTION_REVERTED"));
    when(gateway.inspect(anyString(), anyString()))
        .thenReturn(
            new EscrowGateway.Observation(
                null,
                PUBLISHER,
                null,
                "Missing",
                null,
                0,
                0,
                null,
                null,
                "102",
                1700000000,
                hash(102)));
    mvc.perform(
            post("/api/tasks/" + id + "/transactions")
                .header("Authorization", "Bearer " + token(PUBLISHER))
                .contentType("application/json")
                .content(values.json(Map.of("action", "CREATE", "txHash", hash(1)))))
        .andExpect(status().isAccepted());
    mvc.perform(
            get("/api/tasks/" + id + "/transactions/" + hash(1))
                .header("Authorization", "Bearer " + token(PUBLISHER)))
        .andExpect(jsonPath("$.data.status").value("FAILED"));
    assertEquals(
        "FAILED",
        db.queryForObject("SELECT sync_status FROM task_info WHERE id=?", String.class, id));
    assertEquals(
        0, db.queryForObject("SELECT ever_published FROM task_info WHERE id=?", Integer.class, id));
  }

  @Test
  void invalidRegistrationCannotDowngradeAnAlreadyConfirmedSnapshot() throws Exception {
    var task = create();
    String id = task.get("id").asText();
    var p =
        values.map(db.queryForObject("SELECT payload FROM task_info WHERE id=?", String.class, id));
    p.putAll(
        Values.fields(
            "chainTaskId",
            "42",
            "worker",
            WORKER,
            "recordStatus",
            "PUBLISHED",
            "chainStatus",
            "Submitted",
            "syncStatus",
            "CONFIRMED"));
    db.update(
        "UPDATE task_info SET"
            + " chain_task_id='42',worker=?,record_status='PUBLISHED',chain_status='Submitted',ever_published=1,payload=?"
            + " WHERE id=?",
        WORKER,
        values.json(p),
        id);
    db.update(
        "INSERT INTO"
            + " task_snapshot(id,task_id,kind,author,digest,payload,confirmation_status,created_at)"
            + " VALUES('snapshot',?,'SUBMISSION',?,?,'{}','CONFIRMED',?)",
        id,
        WORKER,
        hash(555),
        Instant.now().toString());
    when(gateway.inspect(anyString(), anyString()))
        .thenReturn(
            new EscrowGateway.Observation(
                "42",
                PUBLISHER,
                WORKER,
                "Submitted",
                "100000000",
                2000000000L,
                2000000000L,
                hash(555),
                null,
                "102",
                1700000000,
                hash(102)));
    when(verifier.verify(any()))
        .thenReturn(
            new TransactionVerifier.Verification(
                TransactionVerifier.Status.FAILED, null, null, 0, "TRANSACTION_MISMATCH"));
    mvc.perform(
            post("/api/tasks/" + id + "/transactions")
                .header("Authorization", "Bearer " + token(WORKER))
                .contentType("application/json")
                .content(
                    values.json(
                        Map.of("action", "SUBMIT", "txHash", hash(1), "snapshotId", "snapshot"))))
        .andExpect(status().isAccepted());
    mvc.perform(
            get("/api/tasks/" + id + "/transactions/" + hash(1))
                .header("Authorization", "Bearer " + token(WORKER)))
        .andExpect(jsonPath("$.data.status").value("FAILED"));
    assertEquals(
        "CONFIRMED",
        db.queryForObject(
            "SELECT confirmation_status FROM task_snapshot WHERE id='snapshot'", String.class));
  }
}
