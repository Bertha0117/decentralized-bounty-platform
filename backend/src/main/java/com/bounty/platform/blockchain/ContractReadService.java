package com.bounty.platform.blockchain;

import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import java.math.BigInteger;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.web3j.abi.TypeReference;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;

@Service
public class ContractReadService {
  private final ChainClient rpc;
  private final NetworkConfig network;
  private final JdbcTemplate db;

  public ContractReadService(ChainClient rpc, NetworkConfig network, JdbcTemplate db) {
    this.rpc = rpc;
    this.network = network;
    this.db = db;
  }

  public long confirmed() {
    long n = rpc.head() - network.confirmations + 1L;
    if (n < 0) throw Problem.unavailable();
    return n;
  }

  public String uint(String contract, String method, List<Type> input, long block) {
    return rpc.call(
            contract, new Function(method, input, List.of(new TypeReference<Uint256>() {})), block)
        .get(0)
        .getValue()
        .toString();
  }

  public String address(String contract, String method, List<Type> input, long block) {
    return Values.address(
        rpc.call(
                contract,
                new Function(method, input, List.of(new TypeReference<Address>() {})),
                block)
            .get(0)
            .getValue()
            .toString());
  }

  public Map<String, Object> assets(String user) {
    long block = confirmed();
    String hash = rpc.header(block).hash();
    List<Object> assets = new ArrayList<>();
    for (String name : List.of("MockUSDC", "BountyToken", "WETH")) {
      String contract = network.address(name);
      assets.add(
          Values.fields(
              "address",
              contract,
              "symbol",
              name.equals("MockUSDC") ? "mUSDC" : name.equals("BountyToken") ? "BOUNTY" : "WETH",
              "decimals",
              name.equals("MockUSDC") ? 6 : 18,
              "balance",
              uint(contract, "balanceOf", List.of(new Address(user)), block)));
    }
    String nativeBalance = rpc.balance(user, block);
    stable(block, hash);
    return Values.fields(
        "walletAddress",
        user,
        "asOfBlock",
        Long.toString(block),
        "nativeBalance",
        nativeBalance,
        "tokens",
        assets);
  }

  public Map<String, Object> staking(String user) {
    long block = confirmed();
    String hash = rpc.header(block).hash(), contract = network.address("Staking");
    Map<String, Object> result =
        Values.fields(
            "walletAddress",
            user,
            "asOfBlock",
            Long.toString(block),
            "tokenAddress",
            network.address("BountyToken"),
            "decimals",
            18);
    for (String method : List.of("stakedBalance", "earned", "stakingDuration"))
      result.put(method, uint(contract, method, List.of(new Address(user)), block));
    for (String method : List.of("availableRewards", "totalStaked", "aprBps"))
      result.put(method, uint(contract, method, List.of(), block));
    stable(block, hash);
    return result;
  }

  private void stable(long block, String hash) {
    if (!rpc.header(block).hash().equals(hash)) throw Problem.unavailable();
  }

  private boolean knownPair(String pair) {
    return pair.equals(network.address("AMMPair"))
        || db.queryForObject(
                "SELECT COUNT(*) FROM chain_pair WHERE network_key=? AND address=?",
                Long.class,
                network.networkKey,
                pair)
            > 0;
  }

  public Map<String, Object> pool(String input) {
    String pair = input == null ? network.address("AMMPair") : Values.address(input);
    if (!knownPair(pair)) throw Problem.bad("交易池不属于当前平台部署");
    long block = confirmed();
    String hash = rpc.header(block).hash();
    String token0 = address(pair, "token0", List.of(), block),
        token1 = address(pair, "token1", List.of(), block);
    var reserves =
        rpc.call(
            pair,
            new Function(
                "getReserves",
                List.of(),
                List.of(new TypeReference<Uint112>() {}, new TypeReference<Uint112>() {})),
            block);
    String supply = uint(pair, "totalSupply", List.of(), block);
    stable(block, hash);
    return Values.fields(
        "pairAddress",
        pair,
        "token0",
        token0,
        "token1",
        token1,
        "reserve0",
        reserves.get(0).getValue().toString(),
        "reserve1",
        reserves.get(1).getValue().toString(),
        "totalSupply",
        supply,
        "lpDecimals",
        18,
        "asOfBlock",
        Long.toString(block));
  }

  public List<String> pairs() {
    var set = new LinkedHashSet<String>();
    set.add(network.address("AMMPair"));
    for (var r :
        db.queryForList(
            "SELECT address FROM chain_pair WHERE network_key=? ORDER BY creation_block,address",
            network.networkKey)) set.add((String) r.get("address"));
    return new ArrayList<>(set);
  }

  public Map<String, Object> quote(String from, String to, String amount, String slippage) {
    String tokenIn = Values.address(from), tokenOut = Values.address(to);
    BigInteger input = Values.uint(amount, 256);
    if (input.signum() == 0 || tokenIn.equals(tokenOut)) throw Problem.bad("兑换参数错误");
    int bps;
    try {
      bps = slippage == null ? 50 : Integer.parseInt(slippage);
    } catch (Exception e) {
      throw Problem.bad("滑点基点格式错误");
    }
    if (bps < 0 || bps > 10000) throw Problem.bad("滑点基点必须为0至10000");
    long block = confirmed();
    String hash = rpc.header(block).hash();
    String pair =
        address(
            network.address("AMMFactory"),
            "getPair",
            List.of(new Address(tokenIn), new Address(tokenOut)),
            block);
    if (pair.matches("0x0{40}")) throw new Problem(400, "PAIR_NOT_FOUND", "交易对尚未创建");
    String amountOut =
        uint(
            network.address("AMMRouter"),
            "getAmountOut",
            List.of(new Address(tokenIn), new Address(tokenOut), new Uint256(input)),
            block);
    stable(block, hash);
    return Values.fields(
        "tokenIn",
        tokenIn,
        "tokenOut",
        tokenOut,
        "pairAddress",
        pair,
        "amountIn",
        input.toString(),
        "amountOut",
        amountOut,
        "slippageBps",
        bps,
        "minimumAmountOut",
        new BigInteger(amountOut)
            .multiply(BigInteger.valueOf(10000 - bps))
            .divide(BigInteger.valueOf(10000))
            .toString(),
        "asOfBlock",
        Long.toString(block));
  }

  public Map<String, Object> voting(String user) {
    long block = confirmed();
    String hash = rpc.header(block).hash();
    String token = network.address("BountyToken"), governor = network.address("BountyGovernor");
    String votes = uint(token, "getVotes", List.of(new Address(user)), block),
        threshold = uint(governor, "proposalThreshold", List.of(), block),
        delegate = address(token, "delegates", List.of(new Address(user)), block);
    stable(block, hash);
    return Values.fields(
        "walletAddress",
        user,
        "delegate",
        delegate,
        "votes",
        votes,
        "proposalThreshold",
        threshold,
        "meetsCurrentProposalThreshold",
        new BigInteger(votes).compareTo(new BigInteger(threshold)) >= 0,
        "asOfBlock",
        Long.toString(block));
  }
}
