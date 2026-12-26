package com.bounty.platform.common;

import java.util.UUID;

public record Api<T>(String code, String message, T data, String requestId) {
  public static <T> Api<T> ok(T data) {
    return new Api<>("OK", "success", data, UUID.randomUUID().toString());
  }

  public static Api<Void> error(String code, String message) {
    return new Api<>(code, message, null, UUID.randomUUID().toString());
  }
}
