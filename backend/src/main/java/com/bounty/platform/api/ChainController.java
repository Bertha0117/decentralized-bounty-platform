package com.bounty.platform.api;

import com.bounty.platform.auth.Identity;
import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.*;
import com.bounty.platform.governance.GovernanceService;
import com.bounty.platform.history.HistoryService;
import java.util.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ChainController {
  private final Identity identity;
  private final ChainSyncService sync;
  private final HistoryService history;
  private final ContractReadService reads;
  private final GovernanceService governance;

  public ChainController(
      Identity identity,
      ChainSyncService sync,
      HistoryService history,
      ContractReadService reads,
      GovernanceService governance) {
    this.identity = identity;
    this.sync = sync;
    this.history = history;
    this.reads = reads;
    this.governance = governance;
  }

  @GetMapping("/chain/sync-status")
  public Api<?> sync() {
    return Api.ok(sync.status());
  }

  @GetMapping("/chain/events")
  public Api<?> events(@RequestParam Map<String, String> q) {
    return Api.ok(history.events("ALL", q.get("walletAddress"), q));
  }

  @GetMapping("/chain/tasks")
  public Api<?> chainTasks(@RequestParam Map<String, String> q) {
    return Api.ok(history.chainTasks(q));
  }

  @GetMapping("/transactions")
  public Api<?> transactions(@RequestParam Map<String, String> q) {
    return Api.ok(history.transactions(identity.required(), q));
  }

  @GetMapping("/transactions/registrations")
  public Api<?> registrations(@RequestParam Map<String, String> q) {
    return Api.ok(history.registrations(identity.required(), q));
  }

  @GetMapping("/amm/history")
  public Api<?> amm(@RequestParam Map<String, String> q) {
    return Api.ok(history.events("AMM", q.get("walletAddress"), q));
  }

  @GetMapping("/amm/pairs")
  public Api<?> pairs() {
    return Api.ok(reads.pairs());
  }

  @GetMapping("/amm/pool")
  public Api<?> pool(@RequestParam(required = false) String pairAddress) {
    return Api.ok(reads.pool(pairAddress));
  }

  @GetMapping("/amm/quote")
  public Api<?> quote(
      @RequestParam String tokenIn,
      @RequestParam String tokenOut,
      @RequestParam String amountIn,
      @RequestParam(required = false) String slippageBps) {
    return Api.ok(reads.quote(tokenIn, tokenOut, amountIn, slippageBps));
  }

  @GetMapping("/staking/history")
  public Api<?> stakingHistory(@RequestParam Map<String, String> q) {
    return Api.ok(history.events("STAKING", identity.required(), q));
  }

  @GetMapping("/staking/summary")
  public Api<?> staking() {
    return Api.ok(reads.staking(identity.required()));
  }

  @GetMapping("/user/assets")
  public Api<?> assets() {
    return Api.ok(reads.assets(identity.required()));
  }

  @GetMapping("/dao/proposals")
  public Api<?> proposals(@RequestParam Map<String, String> q) {
    return Api.ok(governance.list(q));
  }

  @GetMapping("/dao/proposals/{id}")
  public Api<?> proposal(@PathVariable String id) {
    return Api.ok(governance.detail(id));
  }

  @GetMapping("/dao/proposals/{id}/votes")
  public Api<?> votes(@PathVariable String id, @RequestParam Map<String, String> q) {
    governance.cached(id);
    var input = new HashMap<>(q);
    input.put("proposalId", id);
    return Api.ok(history.events("VOTES", null, input));
  }

  @GetMapping("/dao/voting-power")
  public Api<?> voting() {
    return Api.ok(reads.voting(identity.required()));
  }

  @GetMapping("/statistics/overview")
  public Api<?> overview() {
    return Api.ok(history.overview(null));
  }

  @GetMapping("/statistics/me")
  public Api<?> mine() {
    return Api.ok(history.overview(identity.required()));
  }

  @GetMapping("/statistics/activity")
  public Api<?> activity(@RequestParam Map<String, String> q) {
    String scope = q.getOrDefault("scope", "PUBLIC");
    if (!Set.of("PUBLIC", "MINE").contains(scope)) throw Problem.bad("scope错误");
    return Api.ok(history.activity(scope.equals("MINE") ? identity.required() : null, q));
  }
}
