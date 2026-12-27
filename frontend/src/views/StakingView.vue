<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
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
import type { StakingHistoryItem, StakingPool, StakingPosition } from "@/types";
import { lineChartOption } from "@/utils/charts";
import { formatDateTimeShort, formatRelative, formatToken, parseToken, shortAddress } from "@/utils/format";

const route = useRoute();
const app = useAppStore();
const wallet = useWalletStore();
const demo = useDemoStore();
const toast = useToastStore();

const loading = ref(true);
const error = ref("");
const position = ref<StakingPosition>({ staked: "0", earned: "0", duration: 0 });
const pool = ref<StakingPool>({ totalStaked: "0", availableRewards: "0", aprBps: 1250 });
const history = ref<StakingHistoryItem[]>([]);
const liveBountyBalance = ref("0");
const action = ref<"stake" | "unstake">("stake");
const amountInput = ref("");
const busy = ref(false);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [data, assets] = await Promise.all([
      repository.getStakingData(),
      repository.getAssetsData().catch(() => null),
    ]);
    position.value = data.position;
    pool.value = data.pool;
    history.value = data.history;
    liveBountyBalance.value =
      assets?.tokens.find((token) => token.symbol === "BOUNTY")?.balance || "0";
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载质押数据失败";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => app.mode, load);
watch(() => wallet.address, load);

const apr = computed(() => (pool.value.aprBps / 100).toFixed(2));
const stakedHuman = computed(() => formatToken(position.value.staked, 18, 2));
const earnedHuman = computed(() => formatToken(position.value.earned, 18, 2));
const userBalance = computed(() => (wallet.address ? demo.balanceOf(wallet.address) : null));
const balanceBounty = computed(() => {
  if (!wallet.address) return null;
  return app.isDemo && userBalance.value
    ? BigInt(userBalance.value.bounty)
    : BigInt(liveBountyBalance.value || "0");
});
const balanceText = computed(() => (balanceBounty.value !== null ? formatToken(balanceBounty.value, 18, 2) : "—"));
const durationDays = computed(() => Math.floor(position.value.duration / 86400));
const yearlyEstimate = computed(() => (BigInt(position.value.staked || "0") * BigInt(pool.value.aprBps)) / 10000n);
const poolShare = computed(() => {
  const total = BigInt(pool.value.totalStaked || "0");
  if (total <= 0n) return 0;
  return Number((BigInt(position.value.staked || "0") * 10000n) / total) / 100;
});

const amountBig = computed(() => {
  try {
    return parseToken(amountInput.value, 18);
  } catch {
    return 0n;
  }
});

const actionError = computed(() => {
  if (!wallet.isAuthenticated || !amountInput.value.trim()) return "";
  if (amountBig.value <= 0n) return "请输入大于 0 的 BOUNTY 数量";
  if (action.value === "stake") {
    if (balanceBounty.value !== null && amountBig.value > balanceBounty.value) return "BOUNTY 余额不足";
  } else if (amountBig.value > BigInt(position.value.staked || "0")) {
    return "解除质押数量不能超过已质押数量";
  }
  return "";
});

function setMax() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  const target = action.value === "stake" ? balanceBounty.value ?? 0n : BigInt(position.value.staked || "0");
  if (target <= 0n) {
    toast.warning("可用数量为 0", action.value === "stake" ? "当前身份没有 BOUNTY，可先到 AMM 兑换" : "当前没有已质押的 BOUNTY");
    return;
  }
  amountInput.value = formatToken(target, 18, 18, true).replace(/,/g, "");
}

async function doStake() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (actionError.value) return toast.warning("无法质押", actionError.value);
  if (amountBig.value <= 0n) return toast.warning("请输入质押数量");
  busy.value = true;
  try {
    const res = await repository.stake(amountBig.value);
    if (res.ok) {
      amountInput.value = "";
      await load();
    }
  } finally {
    busy.value = false;
  }
}

async function doUnstake() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (actionError.value) return toast.warning("无法解除质押", actionError.value);
  if (amountBig.value <= 0n) return toast.warning("请输入解除质押数量");
  busy.value = true;
  try {
    const res = await repository.unstake(amountBig.value);
    if (res.ok) {
      amountInput.value = "";
      await load();
    }
  } finally {
    busy.value = false;
  }
}

async function doClaim() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (BigInt(position.value.earned || "0") <= 0n) {
    toast.warning("暂无可领取收益", "质押一段时间后收益会逐步累计");
    return;
  }
  busy.value = true;
  try {
    const res = await repository.claimRewards();
    if (res.ok) await load();
  } finally {
    busy.value = false;
  }
}

const yieldOption = computed(() => {
  const earned = Number(earnedHuman.value);
  const days = 30;
  const labels: string[] = [];
  const data: number[] = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(Date.now() - (days - 1 - i) * 86400_000);
    labels.push(String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"));
    const ratio = days > 1 ? i / (days - 1) : 1;
    data.push(Number((earned * Math.pow(ratio, 1.25)).toFixed(2)));
  }
  return lineChartOption(labels, [{ name: "累计收益（BOUNTY）", data, color: "#65A30D", area: true }], "BOUNTY");
});

const hasYield = computed(() => Number(position.value.earned) > 0 && BigInt(position.value.staked) > 0n);
const kindMeta: Record<string, { label: string; tone: string; sign: string }> = {
  stake: { label: "质押", tone: "lime", sign: "+" },
  unstake: { label: "解除质押", tone: "neutral", sign: "−" },
  claim: { label: "领取收益", tone: "success", sign: "+" },
  fund: { label: "奖励注资", tone: "info", sign: "+" },
};
</script>

<template>
  <div class="container page">
    <PageHeader
      eyebrow="STAKING"
      title="BOUNTY 质押"
      description="质押 BOUNTY 获取协议奖励。投票权来自 BountyToken 的委托与快照；质押与治理是相互关联但独立的功能。"
    >
      <template #actions>
        <span class="chip"><AppIcon name="zap" :size="13" /> 当前 APR {{ apr }}%</span>
        <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.Staking" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">
          <AppIcon name="external-link" :size="14" /> Staking 合约
        </a>
      </template>
    </PageHeader>

    <EmptyState v-if="error" icon="alert-circle" title="质押数据加载失败" :description="error">
      <button type="button" class="btn btn-primary btn-sm" @click="load">重试</button>
    </EmptyState>

    <template v-else>
      <div class="grid-4">
        <StatCard tone="lime" label="当前 APR" :value="apr" unit="%" hint="按当前 aprBps 计算，年化口径" icon="trending-up" />
        <StatCard label="协议总质押" :value="formatToken(pool.totalStaked, 18, 0, true)" unit="BOUNTY" :hint="'池子占有率 ' + poolShare.toFixed(2) + '%'" icon="lock" />
        <StatCard label="我的质押" :value="stakedHuman" unit="BOUNTY" :hint="wallet.isAuthenticated ? '已质押 ' + durationDays + ' 天' : '连接钱包后查看'" icon="coins" />
        <StatCard tone="dark" label="待领取收益" :value="earnedHuman" unit="BOUNTY" hint="可随时调用 claim() 领取" icon="gift" />
      </div>

      <div class="staking-grid mt-24">
        <section class="card stake-card">
          <div class="between">
            <div>
              <h2 class="card-title">质押操作</h2>
              <p class="card-sub">授权 BOUNTY 后调用 Staking.stake / unstake，收益由奖励池真实支付。</p>
            </div>
            <span class="chip"><AppIcon name="shield-check" :size="13" /> 非托管</span>
          </div>

          <div class="segmented mt-16">
            <button type="button" class="segment" :class="{ active: action === 'stake' }" @click="action = 'stake'; amountInput = ''">
              <AppIcon name="plus" :size="14" /> 质押
            </button>
            <button type="button" class="segment" :class="{ active: action === 'unstake' }" @click="action = 'unstake'; amountInput = ''">
              <AppIcon name="minus" :size="14" /> 解除质押
            </button>
          </div>

          <div class="amount-panel mt-16">
            <div class="between">
              <span class="small muted">{{ action === "stake" ? "质押数量" : "解除质押数量" }}</span>
              <span class="small muted">
                {{ action === "stake" ? "可用 " + balanceText : "已质押 " + stakedHuman }} BOUNTY
              </span>
            </div>
            <div class="amount-row">
              <input v-model="amountInput" class="amount-input" inputmode="decimal" placeholder="0.0" :aria-label="action === 'stake' ? '质押数量' : '解除质押数量'" />
              <span class="amount-symbol">BOUNTY</span>
              <button type="button" class="max-btn" @click="setMax">MAX</button>
            </div>
          </div>

          <p v-if="actionError" class="stake-error" role="alert"><AppIcon name="alert-circle" :size="15" /> {{ actionError }}</p>

          <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-primary btn-lg btn-block mt-16" @click="wallet.openModal(route.fullPath)">
            <AppIcon name="wallet" :size="17" /> 连接钱包后质押
          </button>
          <button v-else-if="action === 'stake'" type="button" class="btn btn-accent btn-lg btn-block mt-16" :disabled="busy || Boolean(actionError)" @click="doStake">
            <AppIcon :name="busy ? 'loader' : 'lock'" :size="17" :spin="busy" /> {{ busy ? "正在处理…" : "授权 BOUNTY 并质押" }}
          </button>
          <button v-else type="button" class="btn btn-primary btn-lg btn-block mt-16" :disabled="busy || Boolean(actionError)" @click="doUnstake">
            <AppIcon :name="busy ? 'loader' : 'unlock'" :size="17" :spin="busy" /> {{ busy ? "正在处理…" : "解除质押" }}
          </button>

          <p class="stake-footnote">解除质押会返还本金；已累计收益不会丢失，可单独领取。</p>
        </section>

        <section class="card card-pad position-card">
          <div class="between">
            <div>
              <h2 class="card-title">我的质押头寸</h2>
              <p class="card-sub">{{ wallet.isAuthenticated ? wallet.displayName + " · " + shortAddress(wallet.address) : "连接钱包或选择演示身份后查看" }}</p>
            </div>
            <span class="badge tone-lime">{{ wallet.isAuthenticated ? wallet.roleLabel : "未连接" }}</span>
          </div>

          <div class="position-main">
            <span class="position-label">已质押 BOUNTY</span>
            <strong class="position-value nums">{{ stakedHuman }}</strong>
            <span class="position-sub">占协议总质押 {{ poolShare.toFixed(2) }}% · 已质押 {{ durationDays }} 天</span>
          </div>

          <div class="position-grid">
            <div>
              <span>累计收益</span>
              <strong class="nums">{{ earnedHuman }} <small>BOUNTY</small></strong>
            </div>
            <div>
              <span>预计年化收益</span>
              <strong class="nums">{{ formatToken(yearlyEstimate, 18, 2) }} <small>BOUNTY</small></strong>
            </div>
            <div>
              <span>奖励池余额</span>
              <strong class="nums">{{ formatToken(pool.availableRewards, 18, 0, true) }} <small>BOUNTY</small></strong>
            </div>
            <div>
              <span>质押合约</span>
              <a class="mono link small" :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.Staking" target="_blank" rel="noopener noreferrer">{{ shortAddress(CONTRACTS.Staking) }} ↗</a>
            </div>
          </div>

          <div class="claim-box">
            <div>
              <strong>{{ earnedHuman }} BOUNTY</strong>
              <span>可领取收益</span>
            </div>
            <button type="button" class="btn btn-primary" :disabled="busy || (wallet.isAuthenticated && BigInt(position.earned || '0') <= 0n)" @click="doClaim">
              <AppIcon name="gift" :size="15" /> 领取收益
            </button>
          </div>
          <p v-if="!wallet.isAuthenticated" class="small muted mt-8">连接钱包后可领取收益；演示身份“陈默 / 周予”有可领取收益。</p>
        </section>
      </div>

      <div class="staking-lower mt-24">
        <section class="card card-pad">
          <div class="between">
            <div>
              <h3 class="card-title">近 30 日收益曲线</h3>
              <p class="card-sub">按当前头寸与累计收益估算的走势，实际收益以合约 earned(user) 为准</p>
            </div>
            <span class="chip mono">APR {{ apr }}%</span>
          </div>
          <DataChart v-if="hasYield" class="mt-12" :option="yieldOption" :height="240" aria-label="质押收益曲线" />
          <EmptyState v-else icon="trending-up" title="暂无质押收益曲线" description="先质押 BOUNTY，随着时间累计后这里会展示收益走势。" />
        </section>

        <section class="card card-pad mechanics">
          <h3 class="card-title">奖励机制</h3>
          <div class="mechanic-item">
            <span class="mechanic-icon"><AppIcon name="bar-chart" :size="17" /></span>
            <div><strong>奖励公式</strong><p>奖励 ≈ 质押数量 × APR × 质押时间 / 365 天；合约按 18 位精度与时间加权计算。</p></div>
          </div>
          <div class="mechanic-item">
            <span class="mechanic-icon"><AppIcon name="database" :size="17" /></span>
            <div><strong>奖励来源</strong><p>奖励由预先注入 Staking 合约的奖励池支付（fundRewards），余额不足时不会凭空增发。</p></div>
          </div>
          <div class="mechanic-item">
            <span class="mechanic-icon"><AppIcon name="landmark" :size="17" /></span>
            <div><strong>与 DAO 的关系</strong><p>质押与治理独立：投票权来自 BountyToken 的委托与历史快照，普通质押不会自动把票权转给 Staking。</p></div>
          </div>
        </section>
      </div>

      <section class="card history-card mt-24">
        <div class="between">
          <div>
            <h3 class="card-title">质押历史</h3>
            <p class="card-sub">{{ wallet.isAuthenticated ? "当前身份" : "全部演示账户" }}的质押、解除质押与领取记录</p>
          </div>
          <span class="chip"><AppIcon name="history" :size="13" /> {{ history.length }} 条</span>
        </div>
        <div v-if="history.length" class="table-wrap mt-16">
          <table class="data-table">
            <thead><tr><th>类型</th><th>数量</th><th>交易哈希</th><th>时间</th></tr></thead>
            <tbody>
              <tr v-for="h in history" :key="h.id">
                <td><span class="badge" :class="'tone-' + (kindMeta[h.kind]?.tone || 'neutral')">{{ kindMeta[h.kind]?.label || h.kind }}</span></td>
                <td class="mono"><strong>{{ kindMeta[h.kind]?.sign === "−" ? "−" : "+" }}{{ formatToken(h.amount, 18, 2) }} BOUNTY</strong></td>
                <td><TxHash :hash="h.txHash" :link="!app.isDemo" /></td>
                <td class="small muted nowrap">{{ formatDateTimeShort(h.time) }} <span class="muted">· {{ formatRelative(h.time) }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <EmptyState v-else icon="history" title="还没有质押记录" description="质押 BOUNTY 后，每次质押、解除质押与领取收益都会记录在这里。" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.card-title {
  font-size: 16px;
  font-weight: 600;
}
.card-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.5;
}
.staking-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
  gap: 20px;
  align-items: start;
}
.stake-card {
  display: flex;
  flex-direction: column;
  padding: 22px;
}
.segmented {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
  padding: 4px;
  border-radius: 9px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.segment {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 500;
}
.segment.active {
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}
.amount-panel {
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface-2);
}
.amount-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.amount-input {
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
.amount-input::placeholder {
  color: var(--ink-4);
}
.amount-symbol {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-3);
  flex: none;
}
.max-btn {
  padding: 5px 9px;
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
.stake-error {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 10px;
  padding: 9px 11px;
  border-radius: 7px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12px;
}
.stake-footnote {
  margin-top: 10px;
  text-align: center;
  font-size: 11px;
  color: var(--ink-3);
}
.position-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.position-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 16px;
  border-radius: 9px;
  background: var(--black-2);
  color: #fff;
}
.position-label {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}
.position-value {
  font-size: 36px;
  font-weight: 600;
  line-height: 1.15;
  color: var(--lime-bright);
}
.position-sub {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}
.position-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}
.position-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  border-radius: 7px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.position-grid span {
  font-size: 11px;
  color: var(--ink-3);
}
.position-grid strong {
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.position-grid small {
  font-size: 10px;
  color: var(--ink-3);
  font-weight: 400;
}
.claim-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--lime-soft);
  border: 1px solid #D7EFA7;
  flex-wrap: wrap;
}
.claim-box > div {
  display: flex;
  flex-direction: column;
}
.claim-box strong {
  font-size: 16px;
  font-weight: 600;
  color: var(--lime-ink);
  font-variant-numeric: tabular-nums;
}
.claim-box span {
  font-size: 11px;
  color: #40551A;
}
.staking-lower {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.65fr);
  gap: 20px;
  align-items: start;
}
.mechanics {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.mechanic-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.mechanic-icon {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--ink);
  flex: none;
}
.mechanic-item strong {
  font-size: 13px;
  font-weight: 600;
}
.mechanic-item p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
}
.history-card {
  padding: 22px;
}
@media (max-width: 1020px) {
  .staking-grid,
  .staking-lower {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 640px) {
  .stake-card,
  .history-card {
    padding: 16px;
  }
  .position-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .amount-input {
    font-size: 21px;
  }
}
</style>
