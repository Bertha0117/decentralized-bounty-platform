package com.bounty.platform;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.bounty.platform.blockchain.EscrowGateway;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.fasterxml.jackson.databind.*;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.web3j.crypto.*;
import org.web3j.utils.Numeric;

@SpringBootTest(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:member4;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
      "spring.datasource.username=sa",
      "spring.datasource.password=",
      "app.jwt-secret=test-only-secret-which-has-more-than-thirty-two-bytes",
      "app.storage=./target/test-uploads",
      "app.rpc-enabled=false",
      "app.sync.enabled=false"
    })
@AutoConfigureMockMvc
class BusinessIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired JdbcTemplate db;
  @Autowired NetworkConfig network;
  @Autowired org.springframework.security.oauth2.jwt.JwtEncoder encoder;
  @MockitoBean EscrowGateway chain;
  // These small private values are public deterministic test fixtures, never real accounts.
  final Credentials publisher = Credentials.create(BigInteger.valueOf(101).toString(16));
  final Credentials worker = Credentials.create(BigInteger.valueOf(202).toString(16));
  final Credentials stranger = Credentials.create(BigInteger.valueOf(303).toString(16));

  @BeforeEach
  void clear() {
    for (String t :
        List.of(
            "task_transaction",
            "file_link",
            "task_snapshot",
            "task_info",
            "file_info",
            "auth_challenge",
            "app_user")) db.update("DELETE FROM " + t);
    when(chain.inspect(anyString(), anyString()))
        .thenAnswer(
            i ->
                new EscrowGateway.Observation(
                    null,
                    i.getArgument(0),
                    null,
                    "Missing",
                    null,
                    0,
                    0,
                    null,
                    null,
                    "100",
                    Instant.now().getEpochSecond(),
                    "0xblock"));
  }

  JsonNode data(String json) throws Exception {
    return mapper.readTree(json).get("data");
  }

  String json(Object value) throws Exception {
    return mapper.writeValueAsString(value);
  }

  JsonNode challenge(Credentials account) throws Exception {
    return data(
        mvc.perform(
                post("/api/auth/challenge")
                    .contentType("application/json")
                    .header("Origin", "http://localhost:5173")
                    .content(
                        json(
                            Map.of(
                                "walletAddress",
                                account.getAddress(),
                                "chainId",
                                network.chainId))))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  String sign(String message, Credentials account) {
    var s =
        Sign.signPrefixedMessage(message.getBytes(StandardCharsets.UTF_8), account.getEcKeyPair());
    byte[] b = new byte[65];
    System.arraycopy(s.getR(), 0, b, 0, 32);
    System.arraycopy(s.getS(), 0, b, 32, 32);
    b[64] = s.getV()[0];
    return Numeric.toHexString(b);
  }

  String token(Credentials account) throws Exception {
    var c = challenge(account);
    return data(mvc.perform(
                post("/api/auth/login")
                    .contentType("application/json")
                    .content(
                        json(
                            Map.of(
                                "challengeId",
                                c.get("challengeId").asText(),
                                "signature",
                                sign(c.get("message").asText(), account)))))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString())
        .get("accessToken")
        .asText();
  }

  Map<String, Object> taskInput() {
    return Values.fields(
        "chainId",
        network.chainId,
        "escrowAddress",
        network.escrow,
        "title",
        "任务",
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
  }

  JsonNode create(String token) throws Exception {
    return data(
        mvc.perform(
                post("/api/tasks")
                    .header("Authorization", "Bearer " + token)
                    .contentType("application/json")
                    .content(json(taskInput())))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  void observed(JsonNode task, String status, String result, String evidence) {
    when(chain.inspect(eq(publisher.getAddress()), eq(task.get("metadataId").asText())))
        .thenReturn(
            new EscrowGateway.Observation(
                "42",
                publisher.getAddress(),
                status.equals("Open") ? null : worker.getAddress(),
                status,
                "100000000",
                Instant.now().plusSeconds(3600).getEpochSecond(),
                Instant.now().plusSeconds(7200).getEpochSecond(),
                result,
                evidence,
                "120",
                Instant.now().getEpochSecond(),
                "0xblock"));
  }

  @Test
  void challengeReplayAndProfileOwnership() throws Exception {
    var c = challenge(publisher);
    String body =
        json(
            Map.of(
                "challengeId",
                c.get("challengeId").asText(),
                "signature",
                sign(c.get("message").asText(), publisher)));
    mvc.perform(post("/api/auth/login").contentType("application/json").content(body))
        .andExpect(status().isOk());
    mvc.perform(post("/api/auth/login").contentType("application/json").content(body))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("CHALLENGE_USED"));
    String p = token(publisher), w = token(worker);
    mvc.perform(
            patch("/api/user/profile")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content("{\"nickname\":\"发布者\"}"))
        .andExpect(status().isOk());
    mvc.perform(get("/api/user/profile").header("Authorization", "Bearer " + w))
        .andExpect(jsonPath("$.data.walletAddress").value(worker.getAddress()))
        .andExpect(jsonPath("$.data.nickname").value(org.hamcrest.Matchers.not("发布者")));
    mvc.perform(
            patch("/api/user/profile")
                .header("Authorization", "Bearer " + w)
                .contentType("application/json")
                .content("{\"walletAddress\":\"" + publisher.getAddress() + "\"}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void invalidSignatureExpiryOriginAndWrongChain() throws Exception {
    var c = challenge(publisher);
    String id = c.get("challengeId").asText();
    String wrong = sign(c.get("message").asText(), worker);
    mvc.perform(
            post("/api/auth/login")
                .contentType("application/json")
                .content(json(Map.of("challengeId", id, "signature", wrong))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_SIGNATURE"));
    db.update(
        "UPDATE auth_challenge SET expires_at=? WHERE id=?",
        Instant.now().minusSeconds(1).toString(),
        id);
    mvc.perform(
            post("/api/auth/login")
                .contentType("application/json")
                .content(
                    json(
                        Map.of(
                            "challengeId",
                            id,
                            "signature",
                            sign(c.get("message").asText(), publisher)))))
        .andExpect(jsonPath("$.code").value("CHALLENGE_EXPIRED"));
    mvc.perform(
            post("/api/auth/challenge")
                .contentType("application/json")
                .content(json(Map.of("walletAddress", publisher.getAddress(), "chainId", "31337"))))
        .andExpect(status().isBadRequest());
    mvc.perform(
            post("/api/auth/challenge")
                .header("Origin", "https://untrusted.example")
                .contentType("application/json")
                .content(
                    json(
                        Map.of(
                            "walletAddress", publisher.getAddress(), "chainId", network.chainId))))
        .andExpect(status().isForbidden());
  }

  @Test
  void challengeConsumedAtomically() throws Exception {
    var c = challenge(publisher);
    String request =
        json(
            Map.of(
                "challengeId",
                c.get("challengeId").asText(),
                "signature",
                sign(c.get("message").asText(), publisher)));
    var pool = Executors.newFixedThreadPool(2);
    try {
      Callable<Integer> action =
          () ->
              mvc.perform(post("/api/auth/login").contentType("application/json").content(request))
                  .andReturn()
                  .getResponse()
                  .getStatus();
      var calls = pool.invokeAll(List.of(action, action));
      var statuses = new ArrayList<Integer>();
      for (var f : calls) statuses.add(f.get());
      Collections.sort(statuses);
      assertEquals(List.of(200, 400), statuses);
    } finally {
      pool.shutdownNow();
    }
  }

  @Test
  void draftIsolationVersionAndPublishedFreeze() throws Exception {
    String p = token(publisher), w = token(worker);
    var t = create(p);
    String id = t.get("id").asText();
    assertTrue(t.get("chainTaskId").isNull());
    assertTrue(t.get("metadataId").asText().matches("0x[0-9a-f]{64}"));
    mvc.perform(get("/api/tasks/" + id)).andExpect(status().isForbidden());
    mvc.perform(get("/api/tasks/" + id).header("Authorization", "Bearer " + w))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/tasks")).andExpect(jsonPath("$.data.total").value(0));
    mvc.perform(get("/api/tasks").param("scope", "MINE")).andExpect(status().isUnauthorized());
    Map<String, Object> in = taskInput();
    in.remove("chainId");
    in.remove("escrowAddress");
    in.put("version", 1);
    mvc.perform(
            put("/api/tasks/" + id)
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(in)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.version").value(2));
    mvc.perform(
            put("/api/tasks/" + id)
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(in)))
        .andExpect(status().isConflict());
    observed(t, "Open", null, null);
    mvc.perform(get("/api/tasks/" + id).header("Authorization", "Bearer " + p))
        .andExpect(jsonPath("$.data.chainTaskId").value("42"));
    in.put("version", 2);
    mvc.perform(
            put("/api/tasks/" + id)
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(in)))
        .andExpect(status().isConflict());
    mvc.perform(get("/api/tasks")).andExpect(jsonPath("$.data.total").value(1));
  }

  @Test
  void fileOwnershipTypesAndAvatar() throws Exception {
    String p = token(publisher), w = token(worker);
    var file =
        new MockMultipartFile(
            "file", "说明.txt", "text/plain", "test-content".getBytes(StandardCharsets.UTF_8));
    var f =
        data(
            mvc.perform(multipart("/api/files").file(file).header("Authorization", "Bearer " + p))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString());
    String fid = f.get("id").asText();
    assertEquals(
        Values.digest("test-content".getBytes(StandardCharsets.UTF_8)), f.get("sha256").asText());
    mvc.perform(get("/api/files/" + fid + "/content").header("Authorization", "Bearer " + w))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/files/" + fid + "/content").header("Authorization", "Bearer " + p))
        .andExpect(status().isOk())
        .andExpect(
            header()
                .string("Content-Disposition", org.hamcrest.Matchers.containsString("attachment")));
    mvc.perform(
            patch("/api/user/profile")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(Map.of("avatarFileId", fid))))
        .andExpect(status().isBadRequest());
    var input = taskInput();
    input.put("attachmentIds", List.of(fid));
    mvc.perform(
            post("/api/tasks")
                .header("Authorization", "Bearer " + w)
                .contentType("application/json")
                .content(json(input)))
        .andExpect(status().isForbidden());
    mvc.perform(
            multipart("/api/files")
                .file(
                    new MockMultipartFile("file", "fake.png", "image/png", new byte[] {0, 1, 2, 3}))
                .header("Authorization", "Bearer " + p))
        .andExpect(status().isUnsupportedMediaType());
    mvc.perform(
            multipart("/api/files")
                .file(
                    new MockMultipartFile(
                        "file",
                        "malware.exe",
                        "text/plain",
                        "plain text disguised as executable".getBytes(StandardCharsets.UTF_8)))
                .header("Authorization", "Bearer " + p))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("FILE_TYPE_NOT_ALLOWED"));
    mvc.perform(
            multipart("/api/files")
                .file(
                    new MockMultipartFile(
                        "file", "renamed.bin", "application/octet-stream", new byte[] {'M', 'Z', 0, 1}))
                .header("Authorization", "Bearer " + p))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("FILE_TYPE_NOT_ALLOWED"));
  }

  @Test
  void immutableSnapshotsHashAndAuthorization() throws Exception {
    String p = token(publisher), w = token(worker), s = token(stranger);
    var t = create(p);
    String id = t.get("id").asText();
    observed(t, "Claimed", null, null);
    mvc.perform(get("/api/tasks/" + id).header("Authorization", "Bearer " + p))
        .andExpect(status().isOk());
    String first = json(Map.of("description", "实现版本一", "fileIds", List.of()));
    mvc.perform(
            post("/api/tasks/" + id + "/submissions")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(first))
        .andExpect(status().isForbidden());
    var result =
        data(
            mvc.perform(
                    post("/api/tasks/" + id + "/submissions")
                        .header("Authorization", "Bearer " + w)
                        .contentType("application/json")
                        .content(first))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString());
    String hash = result.get("resultHash").asText();
    assertEquals(
        hash, Values.digest(result.get("canonicalJson").asText().getBytes(StandardCharsets.UTF_8)));
    mvc.perform(
            post("/api/tasks/" + id + "/submissions")
                .header("Authorization", "Bearer " + w)
                .contentType("application/json")
                .content(json(Map.of("description", "实现版本二", "fileIds", List.of()))))
        .andExpect(status().isCreated());
    assertEquals(
        2,
        db.queryForObject("SELECT COUNT(*) FROM task_snapshot WHERE task_id=?", Integer.class, id));
    observed(t, "Submitted", hash, null);
    mvc.perform(get("/api/tasks/" + id + "/submissions").header("Authorization", "Bearer " + s))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/tasks/" + id + "/submissions").header("Authorization", "Bearer " + p))
        .andExpect(status().isOk());
    assertEquals(
        "CONFIRMED",
        db.queryForObject(
            "SELECT confirmation_status FROM task_snapshot WHERE id=?",
            String.class,
            result.get("id").asText()));
    mvc.perform(
            post("/api/tasks/" + id + "/disputes")
                .header("Authorization", "Bearer " + w)
                .contentType("application/json")
                .content(json(Map.of("reason", "申请仲裁", "fileIds", List.of()))))
        .andExpect(status().isCreated());
  }

  @Test
  void rpcFailureNeverAuthorizesOrConfirms() throws Exception {
    String p = token(publisher), w = token(worker);
    var t = create(p);
    String id = t.get("id").asText();
    when(chain.inspect(anyString(), anyString())).thenThrow(Problem.unavailable());
    mvc.perform(
            post("/api/tasks/" + id + "/submissions")
                .header("Authorization", "Bearer " + w)
                .contentType("application/json")
                .content(json(Map.of("description", "成果", "fileIds", List.of()))))
        .andExpect(status().isServiceUnavailable());
    mvc.perform(get("/api/tasks/" + id).header("Authorization", "Bearer " + p))
        .andExpect(jsonPath("$.data.recordStatus").value("DRAFT"));
    String tx = "0x" + "a".repeat(64);
    String req = json(Map.of("action", "CREATE", "txHash", tx));
    mvc.perform(
            post("/api/tasks/" + id + "/transactions")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(req))
        .andExpect(status().isAccepted())
        .andExpect(jsonPath("$.data.status").value("PENDING"));
    mvc.perform(
            post("/api/tasks/" + id + "/transactions")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(req))
        .andExpect(status().isAccepted());
    assertEquals(1, db.queryForObject("SELECT COUNT(*) FROM task_transaction", Integer.class));
    mvc.perform(
            get("/api/tasks/" + id + "/transactions/" + tx).header("Authorization", "Bearer " + p))
        .andExpect(jsonPath("$.data.status").value("PENDING"));
  }

  @Test
  void uint256AndJsonValidation() throws Exception {
    String p = token(publisher);
    var input = taskInput();
    input.put("bountyAmount", BigInteger.TWO.pow(256).subtract(BigInteger.ONE).toString());
    mvc.perform(
            post("/api/tasks")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(input)))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.data.bountyAmount").value(input.get("bountyAmount")));
    input.put("bountyAmount", BigInteger.TWO.pow(256).toString());
    mvc.perform(
            post("/api/tasks")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(input)))
        .andExpect(status().isBadRequest());
    input = taskInput();
    input.put("publisher", worker.getAddress());
    mvc.perform(
            post("/api/tasks")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(input)))
        .andExpect(status().isBadRequest());
  }

  @Test
  void networkAndDeploymentIsolation() throws Exception {
    String p = token(publisher);
    var t = create(p);
    mvc.perform(get("/api/config/network"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.chainId").value("11155111"));
    db.update("UPDATE task_info SET network_key='old-deployment' WHERE id=?", t.get("id").asText());
    mvc.perform(get("/api/tasks/" + t.get("id").asText()).header("Authorization", "Bearer " + p))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/tasks").param("scope", "MINE").header("Authorization", "Bearer " + p))
        .andExpect(jsonPath("$.data.total").value(0));
  }

  @Test
  void expiredAndWrongDeploymentTokensAreRejected() throws Exception {
    token(publisher);
    for (boolean expired : List.of(true, false)) {
      var now = Instant.now();
      var claims =
          org.springframework.security.oauth2.jwt.JwtClaimsSet.builder()
              .issuer("bounty-backend")
              .subject(publisher.getAddress())
              .issuedAt(now.minusSeconds(900))
              .expiresAt(expired ? now.minusSeconds(300) : now.plusSeconds(600))
              .claim("chainId", network.chainId)
              .claim("networkKey", expired ? network.networkKey : "wrong-deployment")
              .build();
      String jwt =
          encoder
              .encode(
                  org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(
                      org.springframework.security.oauth2.jwt.JwsHeader.with(
                              org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256)
                          .build(),
                      claims))
              .getTokenValue();
      mvc.perform(get("/api/user/profile").header("Authorization", "Bearer " + jwt))
          .andExpect(status().isUnauthorized());
    }
  }

  @Test
  void onChainTimeBoundariesPreventLateSubmissionsAndDisputes() throws Exception {
    String p = token(publisher), w = token(worker);
    var t = create(p);
    String id = t.get("id").asText();
    long now = Instant.now().getEpochSecond();
    when(chain.inspect(anyString(), anyString()))
        .thenReturn(
            new EscrowGateway.Observation(
                "42",
                publisher.getAddress(),
                worker.getAddress(),
                "Claimed",
                "100000000",
                now,
                0,
                null,
                null,
                "130",
                now,
                "0xblock"));
    mvc.perform(
            post("/api/tasks/" + id + "/submissions")
                .header("Authorization", "Bearer " + w)
                .contentType("application/json")
                .content(json(Map.of("description", "过期成果", "fileIds", List.of()))))
        .andExpect(status().isConflict());
    when(chain.inspect(anyString(), anyString()))
        .thenReturn(
            new EscrowGateway.Observation(
                "42",
                publisher.getAddress(),
                worker.getAddress(),
                "Submitted",
                "100000000",
                now - 3600,
                now,
                null,
                null,
                "130",
                now,
                "0xblock"));
    mvc.perform(
            post("/api/tasks/" + id + "/disputes")
                .header("Authorization", "Bearer " + p)
                .contentType("application/json")
                .content(json(Map.of("reason", "审核期已过", "fileIds", List.of()))))
        .andExpect(status().isConflict());
  }
}
