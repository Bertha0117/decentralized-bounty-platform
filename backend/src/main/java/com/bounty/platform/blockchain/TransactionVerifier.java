package com.bounty.platform.blockchain;

/** Receipt verification is implemented by RpcTransactionVerifier. */
public interface TransactionVerifier {
  Verification verify(Candidate candidate);

  record Candidate(
      String networkKey,
      String chainId,
      String escrowAddress,
      String publisher,
      String metadataId,
      String chainTaskId,
      String registeredBy,
      String action,
      String txHash,
      String expectedDigest,
      String expectedInput) {}

  record Verification(
      Status status,
      String blockNumber,
      String blockHash,
      int confirmations,
      String failureReason) {}

  enum Status {
    PENDING,
    CONFIRMED,
    FAILED,
    REORGED
  }
}
