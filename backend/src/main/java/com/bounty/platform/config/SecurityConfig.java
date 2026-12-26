package com.bounty.platform.config;

import com.bounty.platform.common.Api;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.*;

@Configuration
public class SecurityConfig {
  @Bean
  SecretKeySpec jwtKey(Environment env) {
    byte[] key = env.getProperty("app.jwt-secret", "").getBytes(StandardCharsets.UTF_8);
    if (key.length < 32)
      throw new IllegalStateException("JWT_SECRET must contain at least 32 UTF-8 bytes");
    return new SecretKeySpec(key, "HmacSHA256");
  }

  @Bean
  JwtEncoder encoder(SecretKeySpec key) {
    return new NimbusJwtEncoder(new ImmutableSecret<>(key));
  }

  @Bean
  JwtDecoder decoder(SecretKeySpec key) {
    var decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
    decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer("bounty-backend"));
    return decoder;
  }

  @Bean
  CorsConfigurationSource corsConfigurationSource(Environment env) {
    var c = new CorsConfiguration();
    c.setAllowedOrigins(
        Arrays.stream(env.getRequiredProperty("app.origins").split(","))
            .map(String::trim)
            .toList());
    c.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "OPTIONS"));
    c.setAllowedHeaders(List.of("Authorization", "Content-Type"));
    c.setExposedHeaders(List.of("Content-Disposition"));
    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", c);
    return source;
  }

  @Bean
  SecurityFilterChain security(HttpSecurity http, ObjectMapper mapper) throws Exception {
    var entry =
        (org.springframework.security.web.AuthenticationEntryPoint)
            (req, res, e) -> {
              res.setStatus(401);
              res.setContentType("application/json;charset=UTF-8");
              mapper.writeValue(res.getOutputStream(), Api.error("UNAUTHORIZED", "请重新登录"));
            };
    return http.csrf(c -> c.disable())
        .cors(c -> {})
        .sessionManagement(c -> c.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(
            a ->
                a.requestMatchers("/api/auth/**", "/api/config/network", "/api/health")
                    .permitAll()
                    .requestMatchers(
                        org.springframework.http.HttpMethod.GET,
                        "/api/tasks",
                        "/api/tasks/*",
                        "/api/chain/**",
                        "/api/amm/**",
                        "/api/dao/proposals/**",
                        "/api/dao/proposals",
                        "/api/statistics/overview",
                        "/api/statistics/activity")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .oauth2ResourceServer(o -> o.jwt(j -> {}).authenticationEntryPoint(entry))
        .exceptionHandling(
            e ->
                e.authenticationEntryPoint(entry)
                    .accessDeniedHandler(
                        (req, res, x) -> {
                          res.setStatus(403);
                          res.setContentType("application/json;charset=UTF-8");
                          mapper.writeValue(res.getOutputStream(), Api.error("FORBIDDEN", "无权访问"));
                        }))
        .build();
  }
}
