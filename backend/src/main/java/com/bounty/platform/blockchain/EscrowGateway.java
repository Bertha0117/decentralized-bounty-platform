package com.bounty.platform.blockchain;

/** Member 5 can replace this read adapter and feed confirmed events to the business projection. */
public interface EscrowGateway {
  Observation inspect(String publisher, String metadataId);

  record Observation(
      String taskId,
      String publisher,
      String worker,
      String status,
      String bounty,
      long deadline,
      long reviewEndsAt,
      String resultHash,
      String evidenceHash,
      String blockNumber,
      long blockTime,
      String blockHash) {}
}
