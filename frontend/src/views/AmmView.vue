<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppIcon from "@/components/AppIcon.vue";
import DataChart from "@/components/DataChart.vue";
import EmptyState from "@/components/EmptyState.vue";
import PageHeader from "@/components/PageHeader.vue";
import StatCard from "@/components/StatCard.vue";
import TxHash from "@/components/TxHash.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useDemoStore } from "@/stores/demo";
import { useToastStore } from "@/stores/toast";
import { useWalletStore } from "@/stores/wallet";
import type { LiquidityRecord, PoolState, SwapRecord } from "@/types";
import { getAmountOut, humanPrice, minAfterSlippage, previewLiquidity, priceImpactBps } from "@/utils/amm";
import { lineChartOption } from "@/utils/charts";
import { clamp, formatDateTimeShort, formatToken, parseToken, shortAddress } from "@/utils/format";

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const wallet = useWalletStore();
const demo = useDemoStore();
const toast = useToastStore();

type Tab = "swap" | "liquidity" | "weth" | "history";
const tab = ref<Tab>("swap");
const loading = ref(true);
const error = ref("");
const pool = ref<PoolState | null>(null);
const swaps = ref<SwapRecord[]>([]);
const liquidityOps = ref<LiquidityRecord[]>([]);
const nativeBalance = ref("0");
const wethBalance = ref("0");
const musdcBalance = ref("0");
const bountyBalance = ref("0");
const busy = ref(false);

function tabFromQuery(): Tab {
  const q = String(route.query.tab || "swap");
  return q === "liquidity" || q === "weth" || q === "history" ? q : "swap";
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [data, assets] = await Promise.all([
      repository.getAmmData(),
      repository.getAssetsData().catch(() => null),
    ]);
    pool.value = data.pool;
    swaps.value = data.swaps || [];
    liquidityOps.value = (data.liquidityOps || []) as LiquidityRecord[];
    nativeBalance.value = assets?.nativeBalance || "0";
    wethBalance.value = assets?.tokens.find((token) => token.symbol === "WETH")?.balance || "0";
    musdcBalance.value = assets?.tokens.find((token) => token.symbol === "mUSDC")?.balance || "0";
    bountyBalance.value = assets?.tokens.find((token) => token.symbol === "BOUNTY")?.balance || "0";
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载 AMM 数据失败";
  } finally {
    loading.value = false;
  }
}

function setTab(next: Tab) {
  tab.value = next;
  router.replace({ path: "/amm", query: next === "swap" ? {} : { tab: next } });
}

// ---------- WETH ----------
const wethMode = ref<"wrap" | "unwrap">("wrap");
const wethAmountInput = ref("");
const wethAmountBig = computed(() => safeParse(wethAmountInput.value, 18));
const wethAvailable = computed(() =>
  BigInt(wethMode.value === "wrap" ? nativeBalance.value : wethBalance.value || "0")
);
const wethActionError = computed(() => {
  if (!wethAmountInput.value.trim()) return "";
  if (wethAmountBig.value <= 0n) return "请输入大于 0 的数量";
  if (wethAmountBig.value > wethAvailable.value) {
    return (wethMode.value === "wrap" ? "ETH" : "WETH") + " 余额不足";
  }
  return "";
});

function setWethMax() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (wethAvailable.value <= 0n) {
    toast.warning("余额为 0", wethMode.value === "wrap" ? "当前钱包没有可用 ETH" : "当前钱包没有可用 WETH");
    return;
  }
  wethAmountInput.value = formatToken(wethAvailable.value, 18, 18, true).replace(/,/g, "");
}

async function doWethAction() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (wethActionError.value) {
    toast.warning("无法继续", wethActionError.value);
    return;
  }
  if (wethAmountBig.value <= 0n) {
    toast.warning("请输入数量");
    return;
  }
  busy.value = true;
  try {
    const res =
      wethMode.value === "wrap"
        ? await repository.wrapEth(wethAmountBig.value)
        : await repository.unwrapEth(wethAmountBig.value);
    if (res.ok) {
      wethAmountInput.value = "";
      await load();
    }
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  tab.value = tabFromQuery();
  load();
});
watch(() => route.query.tab, () => (tab.value = tabFromQuery()));
watch(() => app.mode, load);

const reserveMusdc = computed(() => BigInt(pool.value?.reserveMusdc || "0"));
const reserveBounty = computed(() => BigInt(pool.value?.reserveBounty || "0"));
const lpSupply = computed(() => BigInt(pool.value?.lpTotalSupply || "0"));
const price = computed(() => humanPrice(reserveMusdc.value, 6, reserveBounty.value, 18));

const priceChange = computed(() => {
  const hist = pool.value?.priceHistory || [];
  if (hist.length < 2) return 0;
  const last = hist[hist.length - 1].price;
  const prev = hist[hist.length - 2].price;
  return prev > 0 ? ((last - prev) / prev) * 100 : 0;
});

const priceOption = computed(() => {
  const hist = pool.value?.priceHistory || [];
  const labels = hist.map((p) => formatDateTimeShort(p.t).slice(0, 5));
  return lineChartOption(labels, [{ name: "BOUNTY / mUSDC", data: hist.map((p) => p.price), color: "#65A30D", area: true }], "mUSDC");
});

const userBalance = computed(() => {
  if (!wallet.address) return null;
  if (app.isDemo) return demo.balanceOf(wallet.address);
  return {
    musdc: musdcBalance.value,
    bounty: bountyBalance.value,
    lp: "0",
    native: nativeBalance.value,
    weth: wethBalance.value,
  };
});
const lpBalance = computed(() => (userBalance.value ? BigInt(userBalance.value.lp) : 0n));

// ---------- Swap ----------
const swapTokenIn = ref<"mUSDC" | "BOUNTY">("mUSDC");
const amountInInput = ref("");
const presetSlippage = ref(50);
const customSlippage = ref(false);
const customSlippagePct = ref("0.5");

const swapTokenOut = computed<"mUSDC" | "BOUNTY">(() => (swapTokenIn.value === "mUSDC" ? "BOUNTY" : "mUSDC"));
const tokenDecimals = computed(() => (swapTokenIn.value === "mUSDC" ? 6 : 18));
const outDecimals = computed(() => (swapTokenOut.value === "mUSDC" ? 6 : 18));
const slippageBps = computed(() =>
  customSlippage.value ? clamp(Math.round((Number(customSlippagePct.value) || 0) * 100), 1, 5000) : presetSlippage.value
);

const amountInBig = computed(() => {
  try {
    return parseToken(amountInInput.value, tokenDecimals.value);
  } catch {
    return 0n;
  }
});
const reserveIn = computed(() => (swapTokenIn.value === "mUSDC" ? reserveMusdc.value : reserveBounty.value));
const reserveOut = computed(() => (swapTokenIn.value === "mUSDC" ? reserveBounty.value : reserveMusdc.value));
const amountOutBig = computed(() => getAmountOut(amountInBig.value, reserveIn.value, reserveOut.value));
const minOutBig = computed(() => minAfterSlippage(amountOutBig.value, slippageBps.value));
const impactBps = computed(() => priceImpactBps(amountInBig.value, reserveIn.value, reserveOut.value, amountOutBig.value));

const balanceIn = computed(() => {
  if (!userBalance.value) return null;
  return BigInt(swapTokenIn.value === "mUSDC" ? userBalance.value.musdc : userBalance.value.bounty);
});
const balanceOut = computed(() => {
  if (!userBalance.value) return null;
  return BigInt(swapTokenOut.value === "mUSDC" ? userBalance.value.musdc : userBalance.value.bounty);
});

const swapError = computed(() => {
  if (!wallet.isAuthenticated) return "";
  if (!amountInInput.value.trim()) return "";
  if (amountInBig.value <= 0n) return "请输入大于 0 的兑换数量";
  if (balanceIn.value !== null && amountInBig.value > balanceIn.value) return swapTokenIn.value + " 余额不足";
  if (amountOutBig.value <= 0n) return "兑换数量过小，无法获得输出";
  return "";
});

const rateText = computed(() => {
  if (amountInBig.value <= 0n || amountOutBig.value <= 0n) return "—";
  const inHuman = Number(amountInBig.value) / 10 ** tokenDecimals.value;
  const outHuman = Number(amountOutBig.value) / 10 ** outDecimals.value;
  return "1 " + swapTokenIn.value + " ≈ " + (outHuman / inHuman).toFixed(4) + " " + swapTokenOut.value;
});

function flipSwap() {
  swapTokenIn.value = swapTokenOut.value;
  amountInInput.value = "";
}

function setMax() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  const bal = balanceIn.value ?? 0n;
  if (bal <= 0n) {
    toast.warning("余额为 0", "切换演示身份或到任务大厅赚取赏金");
    return;
  }
  amountInInput.value = formatToken(bal, tokenDecimals.value, tokenDecimals.value, true).replace(/,/g, "");
}

async function doSwap() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (swapError.value) {
    toast.warning("无法兑换", swapError.value);
    return;
  }
  if (amountInBig.value <= 0n) {
    toast.warning("请输入兑换数量");
    return;
  }
  busy.value = true;
  try {
    const res = await repository.swapTokens(swapTokenIn.value, amountInBig.value, slippageBps.value);
    if (res.ok) {
      amountInInput.value = "";
      await load();
    }
  } finally {
    busy.value = false;
  }
}

// ---------- Liquidity ----------
const liqMusdcInput = ref("");
const liqBountyInput = ref("");
const removePercent = ref(50);

function safeParse(v: string, decimals: number): bigint {
  try {
    return parseToken(v, decimals);
  } catch {
    return 0n;
  }
}

function humanInput(minimal: bigint, decimals: number): string {
  return formatToken(minimal, decimals, decimals, true).replace(/,/g, "");
}

function syncFromMusdc() {
  const a = safeParse(liqMusdcInput.value, 6);
  if (a <= 0n || reserveMusdc.value <= 0n) return;
  const b = (a * reserveBounty.value) / reserveMusdc.value;
  liqBountyInput.value = formatToken(b, 18, 6, true).replace(/,/g, "");
}

function syncFromBounty() {
  const b = safeParse(liqBountyInput.value, 18);
  if (b <= 0n || reserveBounty.value <= 0n) return;
  const a = (b * reserveMusdc.value) / reserveBounty.value;
  liqMusdcInput.value = formatToken(a, 6, 6, true).replace(/,/g, "");
}

function setLiqPercent(pct: number) {
  if (!wallet.isAuthenticated || !userBalance.value) {
    wallet.openModal(route.fullPath);
    return;
  }
  const musdc = (BigInt(userBalance.value.musdc) * BigInt(pct)) / 100n;
  const bountyBal = BigInt(userBalance.value.bounty);
  const needBounty = reserveMusdc.value > 0n ? (musdc * reserveBounty.value) / reserveMusdc.value : 0n;
  if (musdc <= 0n) {
    toast.warning("mUSDC 余额不足");
    return;
  }
  if (needBounty > bountyBal) {
    const maxMusdc = (bountyBal * reserveMusdc.value) / reserveBounty.value;
    liqMusdcInput.value = humanInput(maxMusdc, 6);
    liqBountyInput.value = humanInput(bountyBal, 18);
  } else {
    liqMusdcInput.value = humanInput(musdc, 6);
    liqBountyInput.value = humanInput(needBounty, 18);
  }
}

const liqMusdcBig = computed(() => safeParse(liqMusdcInput.value, 6));
const liqBountyBig = computed(() => safeParse(liqBountyInput.value, 18));
const liqPreview = computed(() => previewLiquidity(reserveMusdc.value, reserveBounty.value, lpSupply.value, liqMusdcBig.value, liqBountyBig.value));
const liqRatioError = computed(() => {
  if (liqMusdcBig.value <= 0n || liqBountyBig.value <= 0n) return "";
  const expectedBounty = (liqMusdcBig.value * reserveBounty.value) / reserveMusdc.value;
  if (expectedBounty <= 0n) return "";
  const diff = liqBountyBig.value > expectedBounty ? liqBountyBig.value - expectedBounty : expectedBounty - liqBountyBig.value;
  return diff * 1000n > expectedBounty ? "两种代币数量与池子比例偏差较大，实际只按较小的一侧铸造 LP" : "";
});

const addLiqError = computed(() => {
  if (!wallet.isAuthenticated || !app.isDemo || !userBalance.value) return "";
  if (liqMusdcBig.value > BigInt(userBalance.value.musdc)) return "mUSDC 余额不足";
  if (liqBountyBig.value > BigInt(userBalance.value.bounty)) return "BOUNTY 余额不足";
  return "";
});

async function doAddLiquidity() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (liqMusdcBig.value <= 0n || liqBountyBig.value <= 0n) {
    toast.warning("请输入两种代币数量", "添加流动性需要同时提供 mUSDC 与 BOUNTY");
    return;
  }
  if (addLiqError.value) {
    toast.warning("无法添加流动性", addLiqError.value);
    return;
  }
  busy.value = true;
  try {
    const res = await repository.addLiquidity(liqMusdcBig.value, liqBountyBig.value);
    if (res.ok) {
      liqMusdcInput.value = "";
      liqBountyInput.value = "";
      await load();
    }
  } finally {
    busy.value = false;
  }
}

const removeLpBig = computed(() => (lpBalance.value * BigInt(removePercent.value)) / 100n);
const removeMusdcBig = computed(() => (lpSupply.value > 0n ? (reserveMusdc.value * removeLpBig.value) / lpSupply.value : 0n));
const removeBountyBig = computed(() => (lpSupply.value > 0n ? (reserveBounty.value * removeLpBig.value) / lpSupply.value : 0n));
const userPoolShareBps = computed(() => (lpSupply.value > 0n ? Number((lpBalance.value * 10000n) / lpSupply.value) : 0));

async function doRemoveLiquidity() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (removeLpBig.value <= 0n) {
    toast.warning("没有可移除的 LP", "当前身份 LP 余额为 0，或移除比例过小");
    return;
  }
  busy.value = true;
  try {
    const res = await repository.removeLiquidity(removeLpBig.value);
    if (res.ok) {
      removePercent.value = 50;
      await load();
    }
  } finally {
    busy.value = false;
  }
}

// ---------- History ----------
const historyFilter = ref<"all" | "swap" | "liquidity">("all");
const onlyMine = ref(true);

const historyRows = computed(() => {
  const rows: Array<{
    id: string;
    kind: "swap" | "add" | "remove";
    label: string;
    wallet: string;
    pay: string;
    receive: string;
    extra: string;
    txHash: string;
    time: string;
  }> = [];
  for (const s of swaps.value) {
    rows.push({
      id: s.id,
      kind: "swap",
      label: s.tokenIn === "mUSDC" ? "mUSDC → BOUNTY" : "BOUNTY → mUSDC",
      wallet: s.wallet,
      pay: formatToken(s.amountIn, s.tokenIn === "mUSDC" ? 6 : 18, 2) + " " + s.tokenIn,
      receive: "≈ " + formatToken(s.amountOut, s.tokenOut === "mUSDC" ? 6 : 18, 2) + " " + s.tokenOut,
      extra: s.live
        ? "链上实际成交"
        : "影响 " + (s.priceImpactBps / 100).toFixed(2) + "% · 滑点 " + (s.slippageBps / 100).toFixed(2) + "%",
      txHash: s.txHash,
      time: s.time,
    });
  }
  for (const l of liquidityOps.value) {
    rows.push({
      id: l.id,
      kind: l.kind,
      label: l.kind === "add" ? "添加流动性" : "移除流动性",
      wallet: l.wallet,
      pay: l.kind === "add" ? formatToken(l.amountMusdc, 6, 2) + " mUSDC + " + formatToken(l.amountBounty, 18, 2) + " BOUNTY" : "销毁 " + formatToken(l.lpAmount, 18, 2) + " LP",
      receive: l.kind === "add" ? "+" + formatToken(l.lpAmount, 18, 2) + " LP" : formatToken(l.amountMusdc, 6, 2) + " mUSDC + " + formatToken(l.amountBounty, 18, 2) + " BOUNTY",
      extra: l.kind === "add" ? "按池子比例注入" : "按池子比例返还",
      txHash: l.txHash,
      time: l.time,
    });
  }
  let list = rows.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  if (historyFilter.value === "swap") list = list.filter((r) => r.kind === "swap");
  if (historyFilter.value === "liquidity") list = list.filter((r) => r.kind !== "swap");
  if (onlyMine.value && wallet.address) list = list.filter((r) => r.wallet.toLowerCase() === wallet.address!.toLowerCase());
  return list;
});
</script>

<template>
  <div class="container page">
    <PageHeader
      eyebrow="AMM LIQUIDITY"
      title="兑换与流动性"
      description="基于恒定乘积公式 x × y = k 的 BOUNTY / mUSDC 自动做市商。报价、价格影响与滑点保护全部在前端实时计算。"
    >
      <template #actions>
        <span class="chip"><AppIcon name="zap" :size="13" /> 0.3% 手续费</span>
        <span class="chip mono">x × y = k</span>
        <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.AMMRouter" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">
          <AppIcon name="external-link" :size="14" /> AMMRouter
        </a>
      </template>
    </PageHeader>

    <div class="grid-4">
      <StatCard label="BOUNTY 价格" :value="price.toFixed(4)" unit="mUSDC" :delta="(priceChange >= 0 ? '+' : '') + priceChange.toFixed(2) + '%'" :delta-tone="priceChange >= 0 ? 'up' : 'down'" icon="trending-up" />
      <StatCard label="BOUNTY 储备" :value="formatToken(pool?.reserveBounty || '0', 18, 0, true)" unit="BOUNTY" hint="池子中的 BOUNTY" icon="coins" />
      <StatCard label="mUSDC 储备" :value="formatToken(pool?.reserveMusdc || '0', 6, 0, true)" unit="mUSDC" hint="池子中的 mUSDC" icon="database" />
      <StatCard label="24h 兑换量" :value="formatToken(pool?.volume24hMusdc || '0', 6, 0, true)" unit="mUSDC" hint="按 mUSDC 口径统计" icon="activity" />
    </div>

    <div class="amm-tabs mt-24">
      <div class="tabs">
        <button type="button" class="tab" :class="{ active: tab === 'swap' }" @click="setTab('swap')"><AppIcon name="arrow-left-right" :size="15" /> 兑换</button>
        <button type="button" class="tab" :class="{ active: tab === 'liquidity' }" @click="setTab('liquidity')"><AppIcon name="layers" :size="15" /> 流动性</button>
        <button type="button" class="tab" :class="{ active: tab === 'weth' }" @click="setTab('weth')"><AppIcon name="refresh" :size="15" /> WETH</button>
        <button type="button" class="tab" :class="{ active: tab === 'history' }" @click="setTab('history')"><AppIcon name="history" :size="15" /> 历史记录</button>
      </div>
    </div>

    <EmptyState v-if="error" icon="alert-circle" title="AMM 数据加载失败" :description="error">
      <button type="button" class="btn btn-primary btn-sm" @click="load">重试</button>
    </EmptyState>

    <!-- Swap -->
    <div v-else-if="tab === 'swap'" class="amm-grid mt-24">
      <section class="card swap-card">
        <div class="between swap-head">
          <div>
            <h2 class="amm-card-title">兑换 BOUNTY</h2>
            <p class="amm-card-sub">精确输入、最少输出保护，截止时间 20 分钟</p>
          </div>
          <div class="slippage-box">
            <span class="small muted">滑点容忍</span>
            <div class="slippage-chips">
              <button v-for="p in [10, 50, 100]" :key="p" type="button" class="slippage-chip" :class="{ active: !customSlippage && presetSlippage === p }" @click="customSlippage = false; presetSlippage = p">
                {{ p / 100 }}%
              </button>
              <button type="button" class="slippage-chip" :class="{ active: customSlippage }" @click="customSlippage = true">自定义</button>
            </div>
            <div v-if="customSlippage" class="custom-slippage">
              <input v-model="customSlippagePct" class="input input-sm" type="number" min="0.01" max="50" step="0.1" aria-label="自定义滑点百分比" />
              <span>%</span>
            </div>
          </div>
        </div>

        <div class="token-panel">
          <div class="token-panel-head">
            <span>支付</span>
            <span class="token-balance">余额：{{ balanceIn !== null ? formatToken(balanceIn, tokenDecimals, 2) + " " + swapTokenIn : "—" }}</span>
          </div>
          <div class="token-input-row">
            <div class="token-select">
              <span class="token-dot" :class="swapTokenIn.toLowerCase()" />
              <span>{{ swapTokenIn }}</span>
            </div>
            <input v-model="amountInInput" class="token-amount-input" inputmode="decimal" placeholder="0.0" aria-label="支付数量" />
            <button type="button" class="max-btn" @click="setMax">MAX</button>
          </div>
        </div>

        <div class="flip-row">
          <span class="flip-line" />
          <button type="button" class="flip-btn" aria-label="切换兑换方向" title="切换兑换方向" @click="flipSwap">
            <AppIcon name="arrow-down-up" :size="17" />
          </button>
          <span class="flip-line" />
        </div>

        <div class="token-panel to-panel">
          <div class="token-panel-head">
            <span>获得（预估）</span>
            <span class="token-balance">余额：{{ balanceOut !== null ? formatToken(balanceOut, outDecimals, 2) + " " + swapTokenOut : "—" }}</span>
          </div>
          <div class="token-input-row">
            <div class="token-select">
              <span class="token-dot" :class="swapTokenOut.toLowerCase()" />
              <span>{{ swapTokenOut }}</span>
            </div>
            <div class="token-amount-output nums">{{ amountOutBig > 0n ? formatToken(amountOutBig, outDecimals, outDecimals === 6 ? 4 : 6, true) : "0.0" }}</div>
            <span class="token-symbol">{{ swapTokenOut }}</span>
          </div>
        </div>

        <div class="swap-details">
          <div class="detail-row"><span>参考汇率</span><strong>{{ rateText }}</strong></div>
          <div class="detail-row"><span>价格影响</span><strong :class="{ warn: impactBps >= 100, danger: impactBps >= 300 }">{{ (impactBps / 100).toFixed(2) }}%</strong></div>
          <div class="detail-row"><span>手续费（0.3%）</span><strong>{{ amountInBig > 0n ? formatToken((amountInBig * 3n) / 1000n, tokenDecimals, 4, true) + " " + swapTokenIn : "—" }}</strong></div>
          <div class="detail-row"><span>最低收到（滑点 {{ (slippageBps / 100).toFixed(2) }}%）</span><strong>{{ minOutBig > 0n ? formatToken(minOutBig, outDecimals, 4, true) + " " + swapTokenOut : "—" }}</strong></div>
          <div class="detail-row"><span>路由</span><strong class="mono">AMMRouter → AMMPair</strong></div>
        </div>

        <p v-if="impactBps >= 100" class="swap-warn"><AppIcon name="alert-triangle" :size="15" /> 价格影响较大，建议减小兑换数量或拆分交易。</p>
        <p v-if="swapError" class="swap-error" role="alert"><AppIcon name="alert-circle" :size="15" /> {{ swapError }}</p>

        <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-primary btn-lg btn-block" @click="wallet.openModal(route.fullPath)">
          <AppIcon name="wallet" :size="17" /> 连接钱包后兑换
        </button>
        <button v-else type="button" class="btn btn-accent btn-lg btn-block" :disabled="busy || Boolean(swapError)" @click="doSwap">
          <AppIcon :name="busy ? 'loader' : 'arrow-left-right'" :size="17" :spin="busy" />
          {{ busy ? "正在处理兑换…" : "授权 " + swapTokenIn + " 并兑换" }}
        </button>
        <p class="swap-footnote">最终成交价与输出数量以链上区块为准；若储备变化导致低于最低收到数量，交易会回滚。</p>
      </section>

      <div class="stack">
        <section class="card card-pad">
          <div class="between">
            <div>
              <h3 class="amm-card-title">BOUNTY / mUSDC 价格走势</h3>
              <p class="amm-card-sub">来自最近兑换事件与池子储备</p>
            </div>
            <span class="badge" :class="priceChange >= 0 ? 'tone-success' : 'tone-danger'">{{ priceChange >= 0 ? "+" : "" }}{{ priceChange.toFixed(2) }}%</span>
          </div>
          <DataChart v-if="(pool?.priceHistory?.length || 0) > 1" class="mt-12" :option="priceOption" :height="210" aria-label="BOUNTY 对 mUSDC 价格走势" />
          <div v-else class="chart-empty muted small">暂无足够的价格历史数据</div>
        </section>

        <section class="card card-pad">
          <h3 class="amm-card-title">交易池信息</h3>
          <dl class="pool-info">
            <div><dt>Pair 合约</dt><dd><a class="link mono" :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.AMMPair" target="_blank" rel="noopener noreferrer">{{ shortAddress(CONTRACTS.AMMPair, 6, 4) }} ↗</a></dd></div>
            <div><dt>BOUNTY 储备</dt><dd class="mono">{{ formatToken(pool?.reserveBounty || "0", 18, 2) }}</dd></div>
            <div><dt>mUSDC 储备</dt><dd class="mono">{{ formatToken(pool?.reserveMusdc || "0", 6, 2) }}</dd></div>
            <div><dt>LP 总供应</dt><dd class="mono">{{ formatToken(pool?.lpTotalSupply || "0", 18, 2) }}</dd></div>
            <div><dt>手续费</dt><dd class="mono">0.30%</dd></div>
            <div><dt>协议</dt><dd class="mono">恒定乘积 AMM</dd></div>
          </dl>
        </section>

        <section class="card card-pad explainer">
          <h3 class="amm-card-title"><AppIcon name="sparkles" :size="16" /> 恒定乘积 AMM</h3>
          <div class="formula mono">x × y = k</div>
          <ul>
            <li>每笔兑换收取 0.3% 手续费，留在池子中增加 LP 价值。</li>
            <li>交易量越大，价格影响越高；滑点容忍度决定最低输出保护。</li>
            <li>LP Token 代表你在池子储备中的份额，可随时按比例移除流动性。</li>
          </ul>
        </section>
      </div>
    </div>

    <!-- Liquidity -->
    <div v-else-if="tab === 'liquidity'" class="mt-24">
      <div class="amm-grid">
        <section class="card card-pad liq-card">
          <div class="between">
            <div>
              <h2 class="amm-card-title">添加流动性</h2>
              <p class="amm-card-sub">按当前池子比例注入 mUSDC 与 BOUNTY，获得 LP 份额</p>
            </div>
            <span class="chip"><AppIcon name="layers" :size="13" /> BOUNTY / mUSDC</span>
          </div>

          <div class="token-panel mt-16">
            <div class="token-panel-head">
              <span>mUSDC</span>
              <span class="token-balance">余额：{{ userBalance ? formatToken(userBalance.musdc, 6, 2) : "—" }} mUSDC</span>
            </div>
            <div class="token-input-row">
              <div class="token-select"><span class="token-dot musdc" /><span>mUSDC</span></div>
              <input v-model="liqMusdcInput" class="token-amount-input" inputmode="decimal" placeholder="0.0" aria-label="mUSDC 数量" @input="syncFromMusdc" />
              <button type="button" class="max-btn" @click="setLiqPercent(25)">25%</button>
            </div>
          </div>

          <div class="plus-row"><AppIcon name="plus" :size="16" /></div>

          <div class="token-panel">
            <div class="token-panel-head">
              <span>BOUNTY</span>
              <span class="token-balance">余额：{{ userBalance ? formatToken(userBalance.bounty, 18, 2) : "—" }} BOUNTY</span>
            </div>
            <div class="token-input-row">
              <div class="token-select"><span class="token-dot bounty" /><span>BOUNTY</span></div>
              <input v-model="liqBountyInput" class="token-amount-input" inputmode="decimal" placeholder="0.0" aria-label="BOUNTY 数量" @input="syncFromBounty" />
              <span class="token-symbol">BOUNTY</span>
            </div>
          </div>

          <div class="liq-preview">
            <div class="detail-row"><span>预计获得 LP</span><strong class="nums">{{ formatToken(liqPreview.minted, 18, 4) }} LP</strong></div>
            <div class="detail-row"><span>占池子份额</span><strong class="nums">{{ (liqPreview.shareBps / 100).toFixed(4) }}%</strong></div>
            <div class="detail-row"><span>池子比例</span><strong class="mono">1 mUSDC ≈ {{ price > 0 ? (1 / price).toFixed(4) : "—" }} BOUNTY</strong></div>
          </div>
          <p v-if="liqRatioError" class="swap-warn"><AppIcon name="alert-triangle" :size="15" /> {{ liqRatioError }}</p>
          <p v-if="addLiqError" class="swap-error"><AppIcon name="alert-circle" :size="15" /> {{ addLiqError }}</p>

          <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-primary btn-lg btn-block mt-12" @click="wallet.openModal(route.fullPath)">
            <AppIcon name="wallet" :size="17" /> 连接钱包后添加流动性
          </button>
          <button v-else type="button" class="btn btn-accent btn-lg btn-block mt-12" :disabled="busy || Boolean(addLiqError) || liqMusdcBig <= 0n || liqBountyBig <= 0n" @click="doAddLiquidity">
            <AppIcon :name="busy ? 'loader' : 'plus'" :size="17" :spin="busy" /> {{ busy ? "正在处理…" : "授权两种代币并添加流动性" }}
          </button>
        </section>

        <section class="card card-pad liq-card">
          <div class="between">
            <div>
              <h2 class="amm-card-title">移除流动性</h2>
              <p class="amm-card-sub">销毁 LP Token，按池子当前比例取回两种代币</p>
            </div>
            <span class="badge tone-lime">我的 LP：{{ formatToken(lpBalance, 18, 2) }}</span>
          </div>

          <div class="remove-percent">
            <button v-for="p in [25, 50, 75, 100]" :key="p" type="button" class="remove-pct-btn" :class="{ active: removePercent === p }" @click="removePercent = p">{{ p }}%</button>
          </div>

          <div class="remove-summary">
            <div class="remove-head">
              <span class="small muted">销毁 LP</span>
              <strong class="nums">{{ formatToken(removeLpBig, 18, 4) }} LP</strong>
            </div>
            <div class="remove-output-grid">
              <div>
                <span>预计取回 mUSDC</span>
                <strong class="nums">{{ formatToken(removeMusdcBig, 6, 2) }}</strong>
              </div>
              <div>
                <span>预计取回 BOUNTY</span>
                <strong class="nums">{{ formatToken(removeBountyBig, 18, 2) }}</strong>
              </div>
            </div>
            <div class="progress"><div class="progress-bar lime" :style="{ width: removePercent + '%' }" /></div>
          </div>

          <dl class="pool-info mt-16">
            <div><dt>我的 LP 余额</dt><dd class="mono">{{ formatToken(lpBalance, 18, 2) }} LP</dd></div>
            <div><dt>我的池子份额</dt><dd class="mono">{{ (userPoolShareBps / 100).toFixed(2) }}%</dd></div>
            <div><dt>LP 总供应</dt><dd class="mono">{{ formatToken(lpSupply, 18, 2) }} LP</dd></div>
          </dl>

          <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-primary btn-lg btn-block mt-12" @click="wallet.openModal(route.fullPath)">
            <AppIcon name="wallet" :size="17" /> 连接钱包后移除流动性
          </button>
          <button v-else type="button" class="btn btn-primary btn-lg btn-block mt-12" :disabled="busy || removeLpBig <= 0n" @click="doRemoveLiquidity">
            <AppIcon :name="busy ? 'loader' : 'minus'" :size="17" :spin="busy" /> {{ busy ? "正在处理…" : "移除 " + removePercent + "% 流动性" }}
          </button>
          <p class="swap-footnote">移除比例按 LP 份额计算，实际返还数量以链上储备为准。</p>
        </section>
      </div>
    </div>

    <!-- WETH -->
    <div v-else-if="tab === 'weth'" class="amm-grid mt-24">
      <section class="card swap-card">
        <div class="between swap-head">
          <div>
            <h2 class="amm-card-title">ETH ↔ WETH 包装</h2>
            <p class="amm-card-sub">直接调用 WETH 合约，按 1:1 包装或赎回，不经过 AMM 池</p>
          </div>
          <span class="chip"><AppIcon name="shield-check" :size="13" /> 1:1 兑付</span>
        </div>

        <div class="segmented">
          <button type="button" class="segment" :class="{ active: wethMode === 'wrap' }" @click="wethMode = 'wrap'; wethAmountInput = ''">ETH → WETH</button>
          <button type="button" class="segment" :class="{ active: wethMode === 'unwrap' }" @click="wethMode = 'unwrap'; wethAmountInput = ''">WETH → ETH</button>
        </div>

        <div class="token-panel">
          <div class="token-panel-head">
            <span>{{ wethMode === "wrap" ? "支付 ETH" : "销毁 WETH" }}</span>
            <span class="token-balance">
              余额：
              {{ formatToken(wethMode === "wrap" ? nativeBalance : wethBalance, 18, 4) }}
              {{ wethMode === "wrap" ? "ETH" : "WETH" }}
            </span>
          </div>
          <div class="token-input-row">
            <div class="token-select">
              <span class="token-dot" :class="wethMode === 'wrap' ? 'eth' : 'weth'" />
              <span>{{ wethMode === "wrap" ? "ETH" : "WETH" }}</span>
            </div>
            <input
              v-model="wethAmountInput"
              class="token-amount-input"
              inputmode="decimal"
              placeholder="0.0"
              :aria-label="wethMode === 'wrap' ? 'ETH 包装数量' : 'WETH 赎回数量'"
            />
            <button type="button" class="max-btn" @click="setWethMax">MAX</button>
          </div>
        </div>

        <div class="swap-details">
          <div class="detail-row"><span>兑付比例</span><strong>1 ETH = 1 WETH</strong></div>
          <div class="detail-row"><span>预计获得</span><strong>{{ formatToken(wethAmountBig, 18, 6, true) }} {{ wethMode === "wrap" ? "WETH" : "ETH" }}</strong></div>
          <div class="detail-row"><span>交互合约</span><strong class="mono">{{ shortAddress(CONTRACTS.WETH, 6, 4) }}</strong></div>
        </div>

        <p v-if="wethActionError" class="swap-error" role="alert"><AppIcon name="alert-circle" :size="15" /> {{ wethActionError }}</p>

        <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-primary btn-lg btn-block" @click="wallet.openModal(route.fullPath)">
          <AppIcon name="wallet" :size="17" /> 连接钱包后操作
        </button>
        <button
          v-else
          type="button"
          class="btn btn-accent btn-lg btn-block"
          :disabled="busy || Boolean(wethActionError) || wethAmountBig <= 0n"
          @click="doWethAction"
        >
          <AppIcon :name="busy ? 'loader' : 'refresh'" :size="17" :spin="busy" />
          {{ busy ? "正在处理…" : wethMode === "wrap" ? "包装为 WETH" : "赎回为 ETH" }}
        </button>
        <p class="swap-footnote">WETH 当前没有 BOUNTY / mUSDC 交易池，因此本页提供真实的 WETH 包装与赎回，不显示会失败的兑换对。</p>
      </section>

      <section class="card card-pad">
        <h3 class="amm-card-title">WETH 合约信息</h3>
        <p class="amm-card-sub">后端 /user/assets 接口已经返回 WETH 余额，前端通过同一合约直接包装与赎回</p>
        <dl class="pool-info mt-16">
          <div><dt>WETH 合约</dt><dd><a class="link mono" :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.WETH" target="_blank" rel="noopener noreferrer">{{ shortAddress(CONTRACTS.WETH, 6, 4) }} ↗</a></dd></div>
          <div><dt>当前 ETH</dt><dd class="mono">{{ formatToken(nativeBalance, 18, 4) }}</dd></div>
          <div><dt>当前 WETH</dt><dd class="mono">{{ formatToken(wethBalance, 18, 4) }}</dd></div>
          <div><dt>精度</dt><dd class="mono">18 decimals</dd></div>
          <div><dt>AMM 交易对</dt><dd>暂无（仅支持包装/赎回）</dd></div>
        </dl>
      </section>
    </div>

    <!-- History -->
    <section v-else class="card history-card mt-24">
      <div class="between history-head">
        <div>
          <h2 class="amm-card-title">AMM 历史记录</h2>
          <p class="amm-card-sub">兑换、添加与移除流动性；来自 AMM 事件索引或演示数据</p>
        </div>
        <div class="row row-wrap">
          <div class="segmented mini">
            <button type="button" class="segment" :class="{ active: historyFilter === 'all' }" @click="historyFilter = 'all'">全部</button>
            <button type="button" class="segment" :class="{ active: historyFilter === 'swap' }" @click="historyFilter = 'swap'">兑换</button>
            <button type="button" class="segment" :class="{ active: historyFilter === 'liquidity' }" @click="historyFilter = 'liquidity'">流动性</button>
          </div>
          <button type="button" class="chip" :class="{ active: onlyMine }" @click="onlyMine = !onlyMine">
            <AppIcon :name="onlyMine ? 'check' : 'user'" :size="13" /> 只看当前身份
          </button>
        </div>
      </div>

      <div v-if="historyRows.length" class="table-wrap mt-16">
        <table class="data-table">
          <thead>
            <tr>
              <th>类型</th>
              <th>操作</th>
              <th>支付 / 销毁</th>
              <th>获得 / 返还</th>
              <th>详情</th>
              <th>交易哈希</th>
              <th>时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in historyRows" :key="row.id">
              <td>
                <span class="badge" :class="row.kind === 'swap' ? 'tone-dark' : row.kind === 'add' ? 'tone-lime' : 'tone-neutral'">
                  {{ row.kind === "swap" ? "兑换" : row.kind === "add" ? "添加" : "移除" }}
                </span>
              </td>
              <td><strong>{{ row.label }}</strong><div class="small muted mono">{{ shortAddress(row.wallet) }}</div></td>
              <td class="mono">{{ row.pay }}</td>
              <td class="mono">{{ row.receive }}</td>
              <td class="small muted">{{ row.extra }}</td>
              <td><TxHash :hash="row.txHash" :link="!app.isDemo" /></td>
              <td class="small muted nowrap">{{ formatDateTimeShort(row.time) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <EmptyState v-else icon="history" title="还没有符合条件的记录" description="切换“只看当前身份”或切换演示身份后再查看。">
        <button type="button" class="btn btn-primary btn-sm" @click="onlyMine = false">查看全部记录</button>
      </EmptyState>
    </section>
  </div>
</template>


<style scoped>
.amm-tabs {
  border-bottom: 1px solid var(--line);
}
.amm-tabs .tabs {
  border-bottom: 0;
}
.amm-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);
  gap: 20px;
  align-items: start;
}
.amm-card-title {
  font-size: 16px;
  font-weight: 600;
}
.amm-card-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
}
.swap-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 22px;
}
.swap-head {
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}
.slippage-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.slippage-chips {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.slippage-chip {
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  font-size: 11px;
  color: var(--ink-3);
}
.slippage-chip:hover {
  border-color: var(--ink);
  color: var(--ink);
}
.slippage-chip.active {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
}
.custom-slippage {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}
.input-sm {
  width: 74px;
  min-height: 30px;
  padding: 0 8px;
  text-align: right;
  font-family: var(--font-mono);
  font-size: 12px;
}
.token-panel {
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface-2);
}
.token-panel.to-panel {
  background: var(--surface);
}
.token-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--ink-3);
}
.token-balance {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.token-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.token-select {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  font-size: 13px;
  font-weight: 600;
  flex: none;
}
.token-dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--ink);
  flex: none;
}
.token-dot.musdc {
  background: #2563EB;
}
.token-dot.bounty {
  background: var(--lime-strong);
}
.token-dot.eth {
  background: #627EEA;
}
.token-dot.weth {
  background: #8C9EFF;
}
.token-dot.bounty-small {
  width: 18px;
}
.token-amount-input {
  flex: 1;
  min-width: 0;
  height: 42px;
  border: 0;
  outline: none;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 26px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.token-amount-input::placeholder {
  color: var(--ink-4);
}
.token-amount-output {
  flex: 1;
  min-width: 0;
  font-size: 26px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.token-symbol {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-3);
  flex: none;
}
.max-btn {
  padding: 4px 8px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: var(--surface);
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  flex: none;
}
.max-btn:hover {
  border-color: var(--lime-strong);
  background: var(--lime-soft);
  color: var(--lime-ink);
}
.flip-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: -4px 0;
}
.flip-line {
  flex: 1;
  height: 1px;
  background: var(--line);
}
.flip-btn {
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  background: var(--surface);
  color: var(--ink);
  transition: transform 0.2s var(--ease), background 0.2s ease, color 0.2s ease;
}
.flip-btn:hover {
  background: var(--ink);
  color: var(--lime-bright);
  transform: rotate(180deg);
}
.swap-details,
.liq-preview {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface-2);
}
.detail-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: var(--ink-3);
}
.detail-row strong {
  color: var(--ink);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.detail-row strong.warn {
  color: var(--warning);
}
.detail-row strong.danger {
  color: var(--danger);
}
.swap-warn,
.swap-error {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  padding: 9px 11px;
  border-radius: 7px;
  background: var(--warning-soft);
  color: var(--warning);
}
.swap-error {
  background: var(--danger-soft);
  color: var(--danger);
}
.swap-footnote {
  font-size: 11px;
  color: var(--ink-3);
  line-height: 1.55;
  text-align: center;
}
.chart-empty {
  display: grid;
  place-items: center;
  height: 200px;
}
.pool-info {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 12px 0 0;
}
.pool-info > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
}
.pool-info dt {
  color: var(--ink-3);
}
.pool-info dd {
  margin: 0;
  color: var(--ink);
  font-weight: 500;
}
.explainer .formula {
  margin: 10px 0;
  padding: 12px;
  border-radius: 7px;
  background: var(--ink);
  color: var(--lime-bright);
  font-size: 18px;
  font-weight: 600;
  text-align: center;
}
.explainer ul {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.explainer li {
  position: relative;
  padding-left: 13px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
}
.explainer li::before {
  content: "";
  position: absolute;
  left: 0;
  top: 7px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--lime-strong);
}
.liq-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.plus-row {
  display: flex;
  justify-content: center;
  color: var(--ink-3);
}
.remove-percent {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.remove-pct-btn {
  height: 34px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--surface);
  font-size: 12px;
  color: var(--ink-2);
  font-family: var(--font-mono);
}
.remove-pct-btn:hover {
  border-color: var(--ink);
}
.remove-pct-btn.active {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--lime-bright);
  font-weight: 600;
}
.remove-summary {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface-2);
}
.remove-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.remove-head strong {
  font-size: 14px;
  font-weight: 600;
}
.remove-output-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.remove-output-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 10px;
  border-radius: 7px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.remove-output-grid span {
  font-size: 11px;
  color: var(--ink-3);
}
.remove-output-grid strong {
  font-size: 15px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.history-card {
  padding: 22px;
}
.history-head {
  align-items: flex-start;
  flex-wrap: wrap;
}
.segmented.mini {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  gap: 2px;
}
.segmented.mini .segment {
  height: 30px;
  padding: 0 12px;
  font-size: 12px;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: var(--ink-3);
}
.segmented.mini .segment.active {
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}
.chip.active {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
}
@media (max-width: 1020px) {
  .amm-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 640px) {
  .swap-card,
  .history-card {
    padding: 16px;
  }
  .token-amount-input,
  .token-amount-output {
    font-size: 21px;
  }
  .token-symbol {
    display: none;
  }
  .slippage-box {
    align-items: flex-start;
  }
  .remove-output-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
