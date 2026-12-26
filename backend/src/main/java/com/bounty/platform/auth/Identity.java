package com.bounty.platform.auth;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

@Component
public class Identity {
  private final NetworkConfig network;

  public Identity(NetworkConfig network) {
    this.network = network;
  }

  public String optional() {
    var a = SecurityContextHolder.getContext().getAuthentication();
    if (a == null || !(a.getPrincipal() instanceof Jwt jwt)) return null;
    if (!network.chainId.equals(jwt.getClaimAsString("chainId"))
        || !network.networkKey.equals(jwt.getClaimAsString("networkKey")))
      throw new Problem(401, "TOKEN_EXPIRED", "网络部署已变化，请重新登录");
    return Values.address(jwt.getSubject());
  }

  public String required() {
    String user = optional();
    if (user == null) throw new Problem(401, "UNAUTHORIZED", "请先登录");
    return user;
  }
}
