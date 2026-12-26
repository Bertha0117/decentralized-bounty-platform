package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import java.math.BigInteger;
import java.util.*;
import org.web3j.abi.FunctionEncoder;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;
import org.web3j.utils.Numeric;

public final class TaskCalls {
  private TaskCalls() {}

  public static String encode(String action, Map<String, Object> task, String digest) {
    String method;
    List<Type> args;
    if (action.equals("CREATE")) {
      method = "createTask";
      args =
          List.of(
              new Bytes32(Numeric.hexStringToByteArray((String) task.get("metadataId"))),
              new Uint256(new BigInteger(task.get("bountyAmount").toString())),
              new Uint64(new BigInteger(task.get("deadline").toString())));
    } else {
      if (task.get("chainTaskId") == null)
        throw new Problem(409, "STATE_CONFLICT", "链上任务尚未关联，请刷新任务详情");
      var id = new Uint256(new BigInteger(task.get("chainTaskId").toString()));
      method =
          switch (action) {
            case "CLAIM" -> "claimTask";
            case "SUBMIT" -> "submitWork";
            case "APPROVE" -> "approveWork";
            case "CLAIM_AFTER_REVIEW" -> "claimAfterReview";
            case "CANCEL" -> "cancelTask";
            case "REFUND_EXPIRED" -> "refundExpired";
            case "OPEN_DISPUTE" -> "openDispute";
            default -> throw Problem.bad("交易action错误");
          };
      args = List.of(id);
      if (action.equals("SUBMIT") || action.equals("OPEN_DISPUTE"))
        args = List.of(id, new Bytes32(Numeric.hexStringToByteArray(Values.hash(digest))));
    }
    return FunctionEncoder.encode(new Function(method, args, List.of()));
  }

  public static String event(String action) {
    return switch (action) {
      case "CREATE" -> "TaskCreated";
      case "CLAIM" -> "TaskClaimed";
      case "SUBMIT" -> "WorkSubmitted";
      case "APPROVE", "CLAIM_AFTER_REVIEW" -> "TaskCompleted";
      case "CANCEL" -> "TaskCancelled";
      case "REFUND_EXPIRED" -> "TaskExpired";
      case "OPEN_DISPUTE" -> "DisputeOpened";
      default -> throw Problem.bad("交易action错误");
    };
  }
}
