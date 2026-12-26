package com.bounty.platform.auth;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.web3j.crypto.*;
import org.web3j.utils.Numeric;

@Service
public class AuthService {
  private final JdbcTemplate db;
  private final NetworkConfig network;
  private final JwtEncoder encoder;
  private final List<String> origins;
  private final long challengeSeconds, jwtSeconds;

  public AuthService(JdbcTemplate db, NetworkConfig network, JwtEncoder encoder, Environment env) {
    this.db = db;
    this.network = network;
    this.encoder = encoder;
    origins =
        Arrays.stream(env.getRequiredProperty("app.origins").split(",")).map(String::trim).toList();
    challengeSeconds = env.getProperty("app.challenge-seconds", Long.class, 300L);
    jwtSeconds = env.getProperty("app.jwt-seconds", Long.class, 7200L);
    for (String origin : origins) {
      var u = URI.create(origin);
      if (u.getAuthority() == null
          || !(u.getScheme().equals("http") || u.getScheme().equals("https"))
          || origin.contains("*")
          || !u.getPath().isEmpty())
        throw new IllegalStateException(
            "FRONTEND_ORIGINS must contain exact HTTP origins without a trailing slash");
    }
  }

  private String origin(String origin) {
    String v = origin == null ? origins.get(0) : origin;
    if (!origins.contains(v)) throw Problem.forbidden();
    return v;
  }

  public Map<String, Object> challenge(String wallet, String chain, String originHeader) {
    wallet = Values.address(wallet);
    if (!network.chainId.equals(chain)) throw new Problem(400, "CHAIN_MISMATCH", "链ID不匹配");
    String origin = origin(originHeader),
        id = UUID.randomUUID().toString(),
        nonce = Values.randomHash().substring(2, 34);
    Instant now = Instant.now(), expires = now.plusSeconds(challengeSeconds);
    String message =
        URI.create(origin).getAuthority()
            + " wants you to sign in with your Ethereum account:\n"
            + Keys.toChecksumAddress(wallet)
            + "\n\nSign in to the bounty platform.\n\nURI: "
            + origin
            + "\nVersion: 1\nChain ID: "
            + chain
            + "\nNonce: "
            + nonce
            + "\nIssued At: "
            + now
            + "\nExpiration Time: "
            + expires
            + "\nRequest ID: "
            + id;
    db.update(
        "INSERT INTO"
            + " auth_challenge(id,wallet_address,chain_id,origin,nonce,message,expires_at,used_flag)"
            + " VALUES(?,?,?,?,?,?,?,0)",
        id,
        wallet,
        chain,
        origin,
        nonce,
        message,
        expires.toString());
    return Values.fields("challengeId", id, "message", message, "expiresAt", expires.toString());
  }

  @Transactional
  public Map<String, Object> login(String id, String signature, String originHeader) {
    var rows = db.queryForList("SELECT * FROM auth_challenge WHERE id=? FOR UPDATE", id);
    if (rows.isEmpty()) throw new Problem(400, "INVALID_SIGNATURE", "登录挑战不存在");
    var row = rows.get(0);
    if (((Number) row.get("used_flag")).intValue() != 0)
      throw new Problem(400, "CHALLENGE_USED", "登录挑战已使用");
    if (!Instant.parse((String) row.get("expires_at")).isAfter(Instant.now()))
      throw new Problem(400, "CHALLENGE_EXPIRED", "登录挑战已过期");
    if (!row.get("origin").equals(origin(originHeader))
        || !row.get("chain_id").equals(network.chainId))
      throw new Problem(400, "INVALID_SIGNATURE", "登录挑战来源或网络不匹配");
    String wallet = (String) row.get("wallet_address");
    try {
      if (signature == null || !signature.matches("0x[0-9a-fA-F]{130}"))
        throw new IllegalArgumentException();
      byte[] bytes = Numeric.hexStringToByteArray(signature);
      int v = Byte.toUnsignedInt(bytes[64]);
      if (v < 27) v += 27;
      if (v != 27 && v != 28) throw new IllegalArgumentException();
      var sig =
          new Sign.SignatureData(
              (byte) v, Arrays.copyOfRange(bytes, 0, 32), Arrays.copyOfRange(bytes, 32, 64));
      String recovered =
          "0x"
              + Keys.getAddress(
                  Sign.signedPrefixedMessageToKey(
                      ((String) row.get("message")).getBytes(StandardCharsets.UTF_8), sig));
      if (!wallet.equalsIgnoreCase(recovered)) throw new IllegalArgumentException();
    } catch (Exception e) {
      throw new Problem(400, "INVALID_SIGNATURE", "钱包签名验证失败");
    }
    if (db.update("UPDATE auth_challenge SET used_flag=1 WHERE id=? AND used_flag=0", id) != 1)
      throw new Problem(400, "CHALLENGE_USED", "登录挑战已使用");
    if (db.queryForObject(
            "SELECT COUNT(*) FROM app_user WHERE wallet_address=?", Long.class, wallet)
        == 0L) {
      try {
        db.update(
            "INSERT INTO app_user(id,wallet_address,nickname,bio,created_at) VALUES(?,?,?,?,?)",
            UUID.randomUUID().toString(),
            wallet,
            "User-" + wallet.substring(2, 8),
            "",
            Instant.now().toString());
      } catch (org.springframework.dao.DuplicateKeyException ignored) {
      }
    }
    var now = Instant.now();
    var claims =
        JwtClaimsSet.builder()
            .issuer("bounty-backend")
            .subject(wallet)
            .issuedAt(now)
            .expiresAt(now.plusSeconds(jwtSeconds))
            .claim("chainId", network.chainId)
            .claim("networkKey", network.networkKey)
            .build();
    String token =
        encoder
            .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
            .getTokenValue();
    return Values.fields(
        "accessToken",
        token,
        "tokenType",
        "Bearer",
        "expiresIn",
        jwtSeconds,
        "user",
        profile(wallet));
  }

  public Map<String, Object> profile(String wallet) {
    var rows = db.queryForList("SELECT * FROM app_user WHERE wallet_address=?", wallet);
    if (rows.isEmpty()) throw new Problem(401, "UNAUTHORIZED", "用户不存在，请重新登录");
    var r = rows.get(0);
    return Values.fields(
        "id",
        r.get("id"),
        "walletAddress",
        r.get("wallet_address"),
        "nickname",
        r.get("nickname"),
        "avatarFileId",
        r.get("avatar_file_id"),
        "bio",
        r.get("bio"),
        "createdAt",
        r.get("created_at"));
  }
}
