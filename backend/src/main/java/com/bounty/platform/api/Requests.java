package com.bounty.platform.api;

import jakarta.validation.constraints.*;
import java.util.*;

public final class Requests {
  private Requests() {}

  public record Challenge(@NotBlank String walletAddress, @NotBlank String chainId) {}

  public record Login(@NotBlank @Size(max = 100) String challengeId, @NotBlank String signature) {}

  public record TaskWrite(
      @NotBlank String chainId,
      @NotBlank String escrowAddress,
      @NotBlank @Size(max = 100) String title,
      @NotBlank @Size(max = 20000) String description,
      @NotBlank String category,
      @NotBlank String bountyAmount,
      @NotNull @Positive Long deadline,
      @NotBlank @Size(max = 10000) String acceptanceCriteria,
      @NotNull @Size(max = 10) List<@NotBlank @Size(max = 36) String> attachmentIds) {}

  public record TaskUpdate(
      @NotBlank @Size(max = 100) String title,
      @NotBlank @Size(max = 20000) String description,
      @NotBlank String category,
      @NotBlank String bountyAmount,
      @NotNull @Positive Long deadline,
      @NotBlank @Size(max = 10000) String acceptanceCriteria,
      @NotNull @Size(max = 10) List<@NotBlank @Size(max = 36) String> attachmentIds,
      @NotNull @Min(1) Integer version) {}

  public record Submission(
      @NotBlank @Size(max = 10000) String description,
      @Size(max = 2048) String repositoryUrl,
      @NotNull @Size(max = 10) List<@NotBlank @Size(max = 36) String> fileIds) {}

  public record Evidence(
      @NotBlank @Size(max = 10000) String reason,
      @NotNull @Size(max = 10) List<@NotBlank @Size(max = 36) String> fileIds) {}

  public record Transaction(
      @NotBlank String action, @NotBlank String txHash, @Size(max = 36) String snapshotId) {}
}
