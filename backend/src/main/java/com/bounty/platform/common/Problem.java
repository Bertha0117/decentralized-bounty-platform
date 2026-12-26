package com.bounty.platform.common;

public class Problem extends RuntimeException {
  public final int status;
  public final String code;

  public Problem(int status, String code, String message) {
    super(message);
    this.status = status;
    this.code = code;
  }

  public static Problem bad(String message) {
    return new Problem(400, "VALIDATION_ERROR", message);
  }

  public static Problem forbidden() {
    return new Problem(403, "FORBIDDEN", "无权访问该记录");
  }

  public static Problem unavailable() {
    return new Problem(503, "CHAIN_UNAVAILABLE", "无法取得可信链上状态，请稍后重试");
  }
}
