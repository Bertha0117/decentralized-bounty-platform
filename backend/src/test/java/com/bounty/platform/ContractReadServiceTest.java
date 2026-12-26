package com.bounty.platform;

import static com.bounty.platform.ChainFixtures.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.bounty.platform.blockchain.*;
import com.bounty.platform.common.Problem;
import com.bounty.platform.config.NetworkConfig;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import org.web3j.abi.datatypes.*;
import org.web3j.abi.datatypes.generated.*;

class ContractReadServiceTest {
  ChainClient rpc;
  NetworkConfig network;
  ContractReadService reads;

  @BeforeEach
  void setup() throws Exception {
    rpc = mock(ChainClient.class);
    network =
        new NetworkConfig(
            new MockEnvironment()
                .withProperty("app.manifest", "classpath:deployments/sepolia/platform.json")
                .withProperty("app.rpc-url", "http://127.0.0.1:1")
                .withProperty("app.confirmations", "2"),
            new DefaultResourceLoader(),
            new ObjectMapper());
    reads = new ContractReadService(rpc, network, mock(JdbcTemplate.class));
    when(rpc.head()).thenReturn(100L);
    when(rpc.header(99)).thenReturn(new ChainClient.Header(99, hash(99), 1700000000));
    when(rpc.balance(anyString(), eq(99L))).thenReturn("1000000000000000000");
    when(rpc.call(anyString(), any(Function.class), eq(99L)))
        .thenAnswer(
            i -> {
              Function f = i.getArgument(1);
              return switch (f.getName()) {
                case "getPair" -> List.of(new Address(network.address("AMMPair")));
                case "token0" -> List.of(new Address(network.address("BountyToken")));
                case "token1" -> List.of(new Address(network.address("MockUSDC")));
                case "getReserves" -> List.of(new Uint112(1000), new Uint112(2000));
                case "getAmountOut" -> List.of(new Uint256(901));
                case "delegates" -> List.of(new Address(WORKER));
                default -> List.of(new Uint256(123));
              };
            });
  }

  @Test
  void quoteUsesIntegerSlippageAndConfirmedBlock() {
    var q = reads.quote(network.address("MockUSDC"), network.address("BountyToken"), "1000", "50");
    assertEquals("901", q.get("amountOut"));
    assertEquals("896", q.get("minimumAmountOut"));
    assertEquals("99", q.get("asOfBlock"));
  }

  @Test
  void unknownPairAndInvalidAmountAreRejected() {
    assertThrows(
        Problem.class,
        () -> reads.quote(network.address("MockUSDC"), network.address("BountyToken"), "0", "50"));
    assertThrows(
        Problem.class,
        () ->
            reads.quote(network.address("MockUSDC"), network.address("BountyToken"), "1", "10001"));
    when(rpc.call(anyString(), any(Function.class), eq(99L)))
        .thenReturn(List.of(new Address("0x" + "0".repeat(40))));
    assertEquals(
        "PAIR_NOT_FOUND",
        assertThrows(
                Problem.class,
                () ->
                    reads.quote(
                        network.address("MockUSDC"), network.address("BountyToken"), "1", "50"))
            .code);
  }

  @Test
  void assetsAndStakingUseRawIntegerStrings() {
    var a = reads.assets(WORKER);
    assertEquals("1000000000000000000", a.get("nativeBalance"));
    assertEquals(3, ((List<?>) a.get("tokens")).size());
    var s = reads.staking(WORKER);
    assertEquals("123", s.get("earned"));
    assertEquals("123", s.get("aprBps"));
    assertEquals("99", s.get("asOfBlock"));
  }

  @Test
  void poolReadAndCanonicalBlockChangeAreHandled() {
    var p = reads.pool(null);
    assertEquals("1000", p.get("reserve0"));
    assertEquals(network.address("BountyToken"), p.get("token0"));
    when(rpc.header(99))
        .thenReturn(
            new ChainClient.Header(99, hash(99), 1), new ChainClient.Header(99, hash(100), 1));
    assertThrows(Problem.class, () -> reads.assets(WORKER));
  }
}
