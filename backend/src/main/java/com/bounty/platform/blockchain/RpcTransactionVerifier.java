package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class RpcTransactionVerifier implements TransactionVerifier {
  private final ChainClient rpc;
  private final NetworkConfig network;
  private final AbiEvents abi;

  public RpcTransactionVerifier(ChainClient rpc, NetworkConfig network, AbiEvents abi) {
    this.rpc = rpc;
    this.network = network;
    this.abi = abi;
  }

  private Verification answer(Status s, ChainClient.Receipt r, int n, String reason) {
    return new Verification(
        s,
        r == null ? null : Long.toString(r.block()),
        r == null ? null : r.blockHash(),
        n,
        reason);
  }

  public Verification verify(Candidate c) {
    if (!network.networkKey.equals(c.networkKey())
        || !network.chainId.equals(c.chainId())
        || !network.escrow.equals(c.escrowAddress()))
      return answer(Status.FAILED, null, 0, "DEPLOYMENT_MISMATCH");
    long head = rpc.head();
    var transaction = rpc.transaction(c.txHash());
    if (transaction.isEmpty()) return answer(Status.PENDING, null, 0, null);
    var tx = transaction.get();
    if (!c.txHash().equalsIgnoreCase(tx.hash())
        || !c.registeredBy().equalsIgnoreCase(tx.from())
        || !c.escrowAddress().equalsIgnoreCase(tx.to())
        || c.expectedInput() == null
        || !c.expectedInput().equalsIgnoreCase(tx.input()))
      return answer(Status.FAILED, null, 0, "TRANSACTION_MISMATCH");
    var receipt = rpc.receipt(c.txHash());
    if (receipt.isEmpty()) return answer(Status.PENDING, null, 0, null);
    var r = receipt.get();
    if (!c.txHash().equalsIgnoreCase(r.hash())
        || tx.block() == null
        || tx.block() != r.block()
        || !Objects.equals(tx.blockHash(), r.blockHash())
        || r.block() > head) return answer(Status.REORGED, r, 0, "NON_CANONICAL_RECEIPT");
    var block = rpc.header(r.block());
    if (!block.hash().equalsIgnoreCase(r.blockHash()))
      return answer(Status.REORGED, r, 0, "NON_CANONICAL_RECEIPT");
    int confirmations = (int) Math.min(Integer.MAX_VALUE, head - r.block() + 1);
    if (confirmations < network.confirmations)
      return answer(Status.PENDING, r, confirmations, null);
    if (!r.success()) return answer(Status.FAILED, r, confirmations, "TRANSACTION_REVERTED");
    boolean matched = false;
    for (var log : r.logs()) {
      if (log.isRemoved()
          || !network.escrow.equalsIgnoreCase(log.getAddress())
          || !r.blockHash().equalsIgnoreCase(log.getBlockHash())
          || !c.txHash().equalsIgnoreCase(log.getTransactionHash())) continue;
      var decoded = abi.decode("BountyEscrow", log);
      if (decoded.isEmpty() || !decoded.get().name().equals(TaskCalls.event(c.action()))) continue;
      var fields = decoded.get().values();
      if (c.action().equals("CREATE")) {
        if (!c.metadataId().equalsIgnoreCase(fields.get("metadataId").toString())
            || !c.publisher().equalsIgnoreCase(fields.get("publisher").toString())) continue;
      } else if (c.chainTaskId() == null || !c.chainTaskId().equals(fields.get("taskId"))) continue;
      if (c.action().equals("SUBMIT")
          && !Objects.equals(c.expectedDigest(), fields.get("resultHash"))) continue;
      if (c.action().equals("OPEN_DISPUTE")
          && !Objects.equals(c.expectedDigest(), fields.get("evidenceHash"))) continue;
      if (Set.of("CLAIM", "SUBMIT").contains(c.action())
          && !c.registeredBy().equalsIgnoreCase(fields.get("worker").toString())) continue;
      if (c.action().equals("OPEN_DISPUTE")
          && !c.registeredBy().equalsIgnoreCase(fields.get("openedBy").toString())) continue;
      matched = true;
      break;
    }
    if (!matched) return answer(Status.FAILED, r, confirmations, "EXPECTED_EVENT_MISSING");
    if (!rpc.header(r.block()).hash().equalsIgnoreCase(r.blockHash()))
      return answer(Status.REORGED, r, 0, "NON_CANONICAL_RECEIPT");
    return answer(Status.CONFIRMED, r, confirmations, null);
  }
}
