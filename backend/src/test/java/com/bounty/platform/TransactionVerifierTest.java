package com.bounty.platform;

import static com.bounty.platform.ChainFixtures.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.Values;
import com.bounty.platform.config.NetworkConfig;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.mock.env.MockEnvironment;
import org.web3j.abi.datatypes.generated.*;

class TransactionVerifierTest {
  ChainClient rpc;
  NetworkConfig network;
  RpcTransactionVerifier verifier;
  TransactionVerifier.Candidate candidate;
  ChainClient.Transaction tx;
  ChainClient.Receipt receipt;
  String expected;

  @BeforeEach
  void setup() throws Exception {
    rpc = mock(ChainClient.class);
    network =
        new NetworkConfig(
            new MockEnvironment()
                .withProperty("app.manifest", "classpath:deployments/sepolia/platform.json")
                .withProperty("app.rpc-url", "http://127.0.0.1:1")
                .withProperty("app.confirmations", "2"),
            new DefaultResourceLoader(),
            new ObjectMapper());
    verifier = new RpcTransactionVerifier(rpc, network, new AbiEvents(network));
    expected =
        TaskCalls.encode(
            "CREATE",
            Values.fields(
                "metadataId", METADATA, "bountyAmount", "100000000", "deadline", 2000000000L),
            null);
    candidate =
        new TransactionVerifier.Candidate(
            network.networkKey,
            network.chainId,
            network.escrow,
            PUBLISHER,
            METADATA,
            null,
            PUBLISHER,
            "CREATE",
            hash(1),
            null,
            expected);
    tx = new ChainClient.Transaction(hash(1), PUBLISHER, network.escrow, expected, 100L, hash(100));
    var event =
        log(
            network.escrow,
            "TaskCreated(uint256,address,bytes32,uint256,uint64)",
            List.of(uint(42), addressTopic(PUBLISHER), METADATA),
            List.of(new Uint256(100000000), new Uint64(2000000000L)),
            100,
            1,
            0,
            hash(100));
    receipt = new ChainClient.Receipt(hash(1), true, 100, hash(100), List.of(event));
    when(rpc.head()).thenReturn(102L);
    when(rpc.transaction(hash(1))).thenReturn(Optional.of(tx));
    when(rpc.receipt(hash(1))).thenReturn(Optional.of(receipt));
    when(rpc.header(100)).thenReturn(new ChainClient.Header(100, hash(100), 1700000000));
  }

  @Test
  void validReceiptConfirms() {
    var v = verifier.verify(candidate);
    assertEquals(TransactionVerifier.Status.CONFIRMED, v.status());
    assertEquals(3, v.confirmations());
  }

  @Test
  void unknownHashAndUnconfirmedReceiptStayPending() {
    when(rpc.transaction(hash(1))).thenReturn(Optional.empty());
    assertEquals(TransactionVerifier.Status.PENDING, verifier.verify(candidate).status());
    when(rpc.transaction(hash(1))).thenReturn(Optional.of(tx));
    when(rpc.head()).thenReturn(100L);
    assertEquals(TransactionVerifier.Status.PENDING, verifier.verify(candidate).status());
  }

  @Test
  void forgedSenderTargetAndCalldataCannotConfirm() {
    for (var wrong :
        List.of(
            new ChainClient.Transaction(hash(1), WORKER, network.escrow, expected, 100L, hash(100)),
            new ChainClient.Transaction(hash(1), PUBLISHER, WORKER, expected, 100L, hash(100)),
            new ChainClient.Transaction(
                hash(1), PUBLISHER, network.escrow, "0xdeadbeef", 100L, hash(100)))) {
      when(rpc.transaction(hash(1))).thenReturn(Optional.of(wrong));
      var v = verifier.verify(candidate);
      assertEquals(TransactionVerifier.Status.FAILED, v.status());
      assertEquals("TRANSACTION_MISMATCH", v.failureReason());
    }
  }

  @Test
  void revertedReceiptIsFailedOnlyAfterConfirmations() {
    when(rpc.receipt(hash(1)))
        .thenReturn(
            Optional.of(new ChainClient.Receipt(hash(1), false, 100, hash(100), List.of())));
    assertEquals(TransactionVerifier.Status.FAILED, verifier.verify(candidate).status());
    when(rpc.head()).thenReturn(100L);
    assertEquals(TransactionVerifier.Status.PENDING, verifier.verify(candidate).status());
  }

  @Test
  void missingOrWrongEventDoesNotConfirm() {
    when(rpc.receipt(hash(1)))
        .thenReturn(Optional.of(new ChainClient.Receipt(hash(1), true, 100, hash(100), List.of())));
    assertEquals("EXPECTED_EVENT_MISSING", verifier.verify(candidate).failureReason());
    var wrong =
        log(
            network.escrow,
            "TaskCreated(uint256,address,bytes32,uint256,uint64)",
            List.of(uint(42), addressTopic(WORKER), METADATA),
            List.of(new Uint256(100000000), new Uint64(2000000000L)),
            100,
            1,
            0,
            hash(100));
    when(rpc.receipt(hash(1)))
        .thenReturn(
            Optional.of(new ChainClient.Receipt(hash(1), true, 100, hash(100), List.of(wrong))));
    assertEquals(TransactionVerifier.Status.FAILED, verifier.verify(candidate).status());
  }

  @Test
  void nonCanonicalBlockIsReorged() {
    when(rpc.header(100)).thenReturn(new ChainClient.Header(100, hash(999), 1700000000));
    assertEquals(TransactionVerifier.Status.REORGED, verifier.verify(candidate).status());
  }

  @Test
  void submitMustMatchTaskAndSnapshotDigest() {
    String digest = hash(888);
    String call = TaskCalls.encode("SUBMIT", Values.fields("chainTaskId", "42"), digest);
    candidate =
        new TransactionVerifier.Candidate(
            network.networkKey,
            network.chainId,
            network.escrow,
            PUBLISHER,
            METADATA,
            "42",
            WORKER,
            "SUBMIT",
            hash(1),
            digest,
            call);
    when(rpc.transaction(hash(1)))
        .thenReturn(
            Optional.of(
                new ChainClient.Transaction(
                    hash(1), WORKER, network.escrow, call, 100L, hash(100))));
    for (boolean valid : List.of(false, true)) {
      var event =
          log(
              network.escrow,
              "WorkSubmitted(uint256,address,bytes32,uint64)",
              List.of(uint(42), addressTopic(WORKER)),
              List.of(
                  new Bytes32(
                      org.web3j.utils.Numeric.hexStringToByteArray(valid ? digest : hash(999))),
                  new Uint64(2000000000L)),
              100,
              1,
              0,
              hash(100));
      when(rpc.receipt(hash(1)))
          .thenReturn(
              Optional.of(new ChainClient.Receipt(hash(1), true, 100, hash(100), List.of(event))));
      assertEquals(
          valid ? TransactionVerifier.Status.CONFIRMED : TransactionVerifier.Status.FAILED,
          verifier.verify(candidate).status());
    }
  }
}
