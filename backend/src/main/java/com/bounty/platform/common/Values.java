package com.bounty.platform.common;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class Values {
  private final ObjectMapper mapper;

  public Values(ObjectMapper mapper) {
    this.mapper = mapper;
  }

  public static String address(String value) {
    if (value == null || !value.matches("0x[0-9a-fA-F]{40}")) throw Problem.bad("钱包地址格式错误");
    return value.toLowerCase(Locale.ROOT);
  }

  public static String hash(String value) {
    if (value == null || !value.matches("0x[0-9a-fA-F]{64}")) throw Problem.bad("摘要或交易哈希格式错误");
    return value.toLowerCase(Locale.ROOT);
  }

  public static BigInteger uint(String value, int bits) {
    if (value == null || !value.matches("0|[1-9][0-9]*")) throw Problem.bad("必须为非负整数十进制字符串");
    var n = new BigInteger(value);
    if (n.bitLength() > bits) throw Problem.bad("整数超出合约范围");
    return n;
  }

  public static String digest(byte[] value) {
    try {
      return "0x" + HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  public static String randomHash() {
    byte[] bytes = new byte[32];
    new SecureRandom().nextBytes(bytes);
    return "0x" + HexFormat.of().formatHex(bytes);
  }

  public String json(Object value) {
    try {
      return mapper.writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  public Map<String, Object> map(String value) {
    try {
      return mapper.readValue(value, new TypeReference<LinkedHashMap<String, Object>>() {});
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  public static Map<String, Object> fields(Object... values) {
    Map<String, Object> m = new LinkedHashMap<>();
    for (int i = 0; i < values.length; i += 2) m.put((String) values[i], values[i + 1]);
    return m;
  }

  public String digestJson(String value) {
    return digest(value.getBytes(StandardCharsets.UTF_8));
  }
}
