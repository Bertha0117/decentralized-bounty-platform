package com.bounty.platform;

import static com.bounty.platform.ChainFixtures.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.bounty.platform.history.HistoryService;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;
import org.web3j.protocol.core.methods.response.Log;

@SpringBootTest(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:chainindex;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
      "spring.datasource.username=sa",
      "spring.datasource.password=",
      "app.jwt-secret=test-only-secret-which-has-more-than-thirty-two-bytes",
      "app.storage=./target/index-uploads",
      "app.rpc-enabled=false",
      "app.sync.enabled=false",
      "app.sync.batch-size=10"
    })
@AutoConfigureMockMvc
class ChainIndexIntegrationTest {
  @Autowired JdbcTemplate db;
  @Autowired ChainSyncService sync;
  @Autowired NetworkConfig network;
  @Autowired HistoryService history;
  @Autowired Values values;
  @Autowired MockMvc mvc;
  @MockitoBean ChainClient rpc;
  @MockitoBean EscrowGateway gateway;
  AtomicInteger branch = new AtomicInteger(1);
  long start;
  List<Log> prefix, oldBranch, newBranch;

  String bh(long number) {
    return hash(number + (branch.get() == 2 && number >= start + 10 ? 1000000000L : 0));
  }

  Log event(
      String contract,
      String signature,
      List<String> indexed,
      List<Type> ordinary,
      long offset,
      int logIndex) {
    long number = start + offset;
    return log(contract, signature, indexed, ordinary, number, offset + 1000, logIndex, bh(number));
  }

  @BeforeEach
  void setup() {
    for (String table :
        List.of(
            "task_transaction",
            "file_link",
            "task_snapshot",
            "task_info",
            "file_info",
            "auth_challenge",
            "app_user",
            "chain_event",
            "chain_transaction",
            "chain_task",
            "chain_pair",
            "chain_sync_anchor",
            "chain_sync_state")) db.update("DELETE FROM " + table);
    start = network.deploymentBlock();
    branch.set(1);
    String escrow = network.escrow;
    prefix = new ArrayList<>();
    prefix.add(
        event(
            escrow,
            "TaskCreated(uint256,address,bytes32,uint256,uint64)",
            List.of(uint(1), addressTopic(PUBLISHER), METADATA),
            List.of(new Uint256(100000000), new Uint64(2000000000L)),
            1,
            0));
    prefix.add(
        event(
            escrow,
            "TaskClaimed(uint256,address)",
            List.of(uint(1), addressTopic(WORKER)),
            List.of(),
            2,
            0));
    prefix.add(
        event(
            escrow,
            "WorkSubmitted(uint256,address,bytes32,uint64)",
            List.of(uint(1), addressTopic(WORKER)),
            List.of(
                new Bytes32(org.web3j.utils.Numeric.hexStringToByteArray(hash(555))),
                new Uint64(2000000000L)),
            3,
            0));
    prefix.add(
        event(
            escrow,
            "TaskCompleted(uint256,address,uint256)",
            List.of(uint(1), addressTopic(WORKER)),
            List.of(new Uint256(100000000)),
            4,
            0));
    prefix.add(
        event(
            network.address("AMMFactory"),
            "PairCreated(address,address,address)",
            List.of(
                addressTopic(network.address("BountyToken")),
                addressTopic(network.address("MockUSDC"))),
            List.of(new Address(PAIR)),
            5,
            0));
    prefix.add(
        event(
            PAIR,
            "Mint(address,uint256,uint256,uint256)",
            List.of(addressTopic(PUBLISHER)),
            List.of(new Uint256(1000), new Uint256(1000), new Uint256(1000)),
            5,
            1));
    prefix.add(
        event(
            PAIR,
            "Swap(address,address,uint256,uint256)",
            List.of(addressTopic(WORKER), addressTopic(network.address("MockUSDC"))),
            List.of(new Uint256(200000000), new Uint256(100)),
            6,
            0));
    prefix.add(
        event(
            PAIR,
            "Transfer(address,address,uint256)",
            List.of(addressTopic(PUBLISHER), addressTopic(WORKER)),
            List.of(new Uint256(100)),
            6,
            1));
    prefix.add(
        event(
            network.address("Staking"),
            "Staked(address,uint256)",
            List.of(addressTopic(WORKER)),
            List.of(new Uint256(100)),
            7,
            0));
    oldBranch = new ArrayList<>();
    oldBranch.add(
        event(
            escrow,
            "TaskCreated(uint256,address,bytes32,uint256,uint64)",
            List.of(uint(2), addressTopic(PUBLISHER), hash(777)),
            List.of(new Uint256(50000000), new Uint64(2000000000L)),
            11,
            0));
    oldBranch.add(
        event(
            escrow,
            "TaskCancelled(uint256,address,uint256)",
            List.of(uint(2), addressTopic(PUBLISHER)),
            List.of(new Uint256(50000000)),
            12,
            0));
    branch.set(2);
    newBranch = new ArrayList<>();
    newBranch.add(
        event(
            escrow,
            "TaskCreated(uint256,address,bytes32,uint256,uint64)",
            List.of(uint(2), addressTopic(PUBLISHER), hash(888)),
            List.of(new Uint256(70000000), new Uint64(2000000000L)),
            11,
            0));
    newBranch.add(
        event(
            escrow,
            "TaskClaimed(uint256,address)",
            List.of(uint(2), addressTopic(WORKER)),
            List.of(),
            12,
            0));
    branch.set(1);
    when(rpc.head()).thenReturn(start + 25);
    when(rpc.header(anyLong()))
        .thenAnswer(
            i -> {
              long n = i.getArgument(0);
              return new ChainClient.Header(n, bh(n), 1700000000L + n - start);
            });
    when(rpc.logs(anyLong(), anyLong(), anyList()))
        .thenAnswer(
            i -> {
              long from = i.getArgument(0), to = i.getArgument(1);
              List<String> addresses = i.getArgument(2);
              List<Log> all = new ArrayList<>(prefix);
              all.addAll(branch.get() == 1 ? oldBranch : newBranch);
              return all.stream()
                  .filter(
                      l ->
                          l.getBlockNumber().longValue() >= from
                              && l.getBlockNumber().longValue() <= to
                              && addresses.contains(l.getAddress()))
                  .toList();
            });
    when(rpc.transaction(anyString()))
        .thenAnswer(
            i -> {
              String txHash = i.getArgument(0);
              List<Log> all = new ArrayList<>(prefix);
              all.addAll(branch.get() == 1 ? oldBranch : newBranch);
              var l =
                  all.stream()
                      .filter(x -> x.getTransactionHash().equals(txHash))
                      .findFirst()
                      .orElseThrow();
              return Optional.of(
                  new ChainClient.Transaction(
                      txHash,
                      PUBLISHER,
                      l.getAddress(),
                      "0x",
                      l.getBlockNumber().longValue(),
                      l.getBlockHash()));
            });
  }

  @Test
  void indexesNewPairsWithoutDoubleCountingAndKeepsOrphanMetadata() {
    sync.syncOnce();
    assertEquals(1, db.queryForObject("SELECT COUNT(*) FROM chain_task", Integer.class));
    assertEquals(1, db.queryForObject("SELECT COUNT(*) FROM chain_pair", Integer.class));
    assertEquals(
        1,
        db.queryForObject(
            "SELECT COUNT(*) FROM chain_event WHERE event_name='Mint'", Integer.class));
    var stats = history.overview(null);
    assertEquals("100000000", stats.get("workerPaidAmount"));
    assertEquals(1L, stats.get("swapCount"));
    assertEquals(
        "Completed",
        db.queryForObject("SELECT status FROM chain_task WHERE chain_task_id='1'", String.class));
    var page = history.chainTasks(Map.of());
    var item = (Map<?, ?>) ((List<?>) page.get("items")).get(0);
    assertNull(item.get("offchainTaskId"));
    assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM task_info", Integer.class));
  }

  @Test
  void cursorIsDurableAndRepeatedPollsDoNotDuplicateLogs() {
    sync.syncOnce();
    sync.syncOnce();
    sync.syncOnce();
    long count =
        db.queryForObject("SELECT COUNT(*) FROM chain_event WHERE canonical_flag=1", Long.class);
    sync.syncOnce();
    sync.syncOnce();
    assertEquals(
        count,
        db.queryForObject("SELECT COUNT(*) FROM chain_event WHERE canonical_flag=1", Long.class));
    assertEquals(start + 25, Long.parseLong(sync.status().get("nextBlock").toString()));
    assertEquals(true, sync.status().get("caughtUp"));
  }

  @Test
  void reorganizationRewindsAndRebuildsOnlyCanonicalStatistics() {
    sync.syncOnce();
    sync.syncOnce();
    assertEquals(
        "Cancelled",
        db.queryForObject("SELECT status FROM chain_task WHERE chain_task_id='2'", String.class));
    assertEquals("50000000", history.overview(null).get("publisherRefundAmount"));
    branch.set(2);
    sync.syncOnce();
    assertEquals(
        "Claimed",
        db.queryForObject("SELECT status FROM chain_task WHERE chain_task_id='2'", String.class));
    assertEquals(
        hash(888),
        db.queryForObject(
            "SELECT metadata_id FROM chain_task WHERE chain_task_id='2'", String.class));
    assertEquals("0", history.overview(null).get("publisherRefundAmount"));
    assertEquals(
        2,
        db.queryForObject(
            "SELECT COUNT(*) FROM chain_event WHERE canonical_flag=0", Integer.class));
  }

  @Test
  void scanFailureDoesNotAdvanceTheCheckpoint() {
    when(rpc.logs(anyLong(), anyLong(), anyList())).thenThrow(Problem.unavailable());
    assertThrows(Problem.class, () -> sync.syncOnce());
    assertEquals(Long.toString(start), sync.status().get("nextBlock"));
    assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM chain_event", Integer.class));
    assertEquals("CHAIN_UNAVAILABLE", sync.status().get("lastError"));
  }

  @Test
  void publicHistoryAndStatisticsAreReadableButPrivateHistoryRequiresJwt() throws Exception {
    sync.syncOnce();
    mvc.perform(get("/api/chain/sync-status")).andExpect(status().isOk());
    mvc.perform(get("/api/amm/history"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(2));
    mvc.perform(get("/api/statistics/overview"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.workerPaidAmount").value("100000000"));
    mvc.perform(get("/api/transactions")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/staking/history")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/chain/events").param("pageSize", "101"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void linksConfirmedEventsToAnExistingDraft() {
    String now = java.time.Instant.now().toString();
    var p =
        Values.fields(
            "id",
            "draft",
            "networkKey",
            network.networkKey,
            "chainTaskId",
            null,
            "publisher",
            PUBLISHER,
            "metadataId",
            METADATA,
            "worker",
            null,
            "recordStatus",
            "DRAFT",
            "chainStatus",
            null,
            "syncStatus",
            "UNSYNCED",
            "version",
            1,
            "lastSyncedBlock",
            null);
    db.update(
        "INSERT INTO"
            + " task_info(id,network_key,chain_id,escrow_address,metadata_id,publisher,title,category,record_status,sync_status,version,ever_published,payload,created_at,updated_at)"
            + " VALUES(?,?,?,?,?,?,'title','DEVELOPMENT','DRAFT','UNSYNCED',1,0,?,?,?)",
        "draft",
        network.networkKey,
        network.chainId,
        network.escrow,
        METADATA,
        PUBLISHER,
        values.json(p),
        now,
        now);
    sync.syncOnce();
    assertEquals(
        "1",
        db.queryForObject("SELECT chain_task_id FROM task_info WHERE id='draft'", String.class));
    assertEquals(
        "Completed",
        db.queryForObject("SELECT chain_status FROM task_info WHERE id='draft'", String.class));
    assertEquals(
        WORKER, db.queryForObject("SELECT worker FROM task_info WHERE id='draft'", String.class));
  }

  @Test
  void dailyStatisticsUseCanonicalEventsAndIgnoreLpTransfers() {
    sync.syncOnce();
    db.update("UPDATE chain_event SET block_time=?", java.time.Instant.now().getEpochSecond());
    var activity = history.activity(null, Map.of("days", "7"));
    var items = (List<?>) activity.get("items");
    assertEquals(7, items.size());
    var today = (Map<?, ?>) items.get(6);
    assertEquals(1L, today.get("createdTasks"));
    assertEquals(1L, today.get("swapCount"));
    assertEquals("100000000", today.get("workerPaidAmount"));
  }
}
