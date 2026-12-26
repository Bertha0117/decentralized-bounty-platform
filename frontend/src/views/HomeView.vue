<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import DataChart from "@/components/DataChart.vue";
import EmptyState from "@/components/EmptyState.vue";
import HeroCanvas from "@/components/HeroCanvas.vue";
import SectionHeading from "@/components/SectionHeading.vue";
import StatCard from "@/components/StatCard.vue";
import TaskCard from "@/components/TaskCard.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useWalletStore } from "@/stores/wallet";
import { activityChartOption, lineChartOption } from "@/utils/charts";
import { humanPrice } from "@/utils/amm";
import { formatDateTimeShort, formatRelative, formatToken, shortAddress } from "@/utils/format";

const app = useAppStore();
const wallet = useWalletStore();

const loading = ref(true);
const homeTaskTab = ref<"latest" | "hot">("latest");
const error = ref("");
const data = ref<Awaited<ReturnType<typeof repository.getHomeData>> | null>(null);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    data.value = await repository.getHomeData();
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载首页数据失败";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => app.mode, load);

const displayTasks = computed(() => {
  if (!data.value) return [];
  return homeTaskTab.value === "hot" ? data.value.hotTasks || [] : data.value.latestTasks;
});
const stats = computed(() => data.value?.stats);
const pool = computed(() => data.value?.pool);
const price = computed(() => {
  if (!pool.value) return 0;
  return humanPrice(BigInt(pool.value.reserveMusdc || "0"), 6, BigInt(pool.value.reserveBounty || "0"), 18);
});
const priceChange = computed(() => {
  const hist = pool.value?.priceHistory || [];
  if (hist.length < 2) return 0;
  const last = hist[hist.length - 1].price;
  const prev = hist[hist.length - 2].price;
  return prev > 0 ? ((last - prev) / prev) * 100 : 0;
});
const priceHistory = computed(() => pool.value?.priceHistory || []);

const priceOption = computed(() => {
  const hist = priceHistory.value;
  const labels = hist.map((p) => formatDateTimeShort(p.t).slice(0, 5));
  return lineChartOption(
    labels,
    [{ name: "BOUNTY / mUSDC", data: hist.map((p) => p.price), color: "#65A30D", area: true }],
    "mUSDC"
  );
});

const activityOption = computed(() => activityChartOption(data.value?.activity || []));

const heroEvents = computed(() => {
  const list = (data.value?.events || []) as Array<Record<string, any>>;
  return list.slice(0, 4).map((e) => ({
    title: e.title || eventLabel(String(e.event || "")),
    detail: e.taskTitle || (e.data && typeof e.data === "object" && e.data.detail) || (e.chainTaskId ? "任务 #" + e.chainTaskId : ""),
    time: e.time || (e.blockTime ? new Date(Number(e.blockTime) * 1000).toISOString() : new Date().toISOString()),
    block: e.blockNumber,
  }));
});

function eventLabel(event: string): string {
  const map: Record<string, string> = {
    TaskCreated: "任务已创建并托管赏金",
    TaskClaimed: "开发者领取任务",
    WorkSubmitted: "成果已提交",
    TaskCompleted: "验收通过，赏金已支付",
    DisputeOpened: "争议已开启，赏金冻结",
    DisputeResolved: "DAO 仲裁结算完成",
    VoteCast: "DAO 投票已记录",
  };
  return map[event] || event || "链上事件";
}

const flowSteps = [
  { no: "01", title: "发布并托管", desc: "发布者填写需求，将 mUSDC 赏金锁定在 BountyEscrow，任务进入任务大厅。", icon: "lock" },
  { no: "02", title: "领取并交付", desc: "开发者领取任务、提交成果说明与附件，后端生成不可变摘要后上链。", icon: "send" },
  { no: "03", title: "验收或争议", desc: "发布者验收后赏金支付给开发者；审核期内任一方可发起争议冻结赏金。", icon: "shield-check" },
  { no: "04", title: "DAO 仲裁结算", desc: "BOUNTY 持有者对仲裁提案投票，提案执行后按比例完成最终结算。", icon: "scale" },
];

const volume24h = computed(() => formatToken(pool.value?.volume24hMusdc || "0", 6, 0, true));
const lpSupply = computed(() => formatToken(pool.value?.lpTotalSupply || "0", 18, 0, true));
</script>

<template>
  <div class="home">
    <section class="hero">
      <HeroCanvas />
      <div class="hero-grid-bg" aria-hidden="true" />
      <div class="container hero-inner">
        <div class="hero-copy">
          <span class="eyebrow eyebrow-light">ETHEREUM · SEPOLIA · SMART ESCROW</span>
          <h1 class="hero-title">BountyDAO</h1>
          <p class="hero-tagline">把赏金交给代码，把履约交给共识。</p>
          <p class="hero-desc">
            面向开发者与发布者的去中心化任务赏金与可信履约平台。赏金托管在智能合约中，成果由验收与 DAO 仲裁共同决定，BOUNTY 在 AMM、质押与治理之间形成完整闭环。
          </p>
          <div class="hero-actions">
            <RouterLink to="/tasks" class="btn btn-accent btn-lg">
              浏览任务 <AppIcon name="arrow-right" :size="17" />
            </RouterLink>
            <RouterLink to="/publish" class="btn btn-on-dark btn-lg">
              <AppIcon name="plus" :size="17" /> 发布任务
            </RouterLink>
            <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-on-dark btn-lg" @click="wallet.openModal('/')">
              <AppIcon name="wallet" :size="17" /> 连接钱包
            </button>
            <RouterLink v-else to="/me" class="btn btn-on-dark btn-lg">
              <AppIcon name="user" :size="17" /> {{ wallet.displayName }} 的工作台
            </RouterLink>
          </div>
          <div class="hero-trust">
            <span><AppIcon name="shield-check" :size="15" /> 合约托管赏金</span>
            <span><AppIcon name="scale" :size="15" /> DAO 争议仲裁</span>
            <span><AppIcon name="layers" :size="15" /> AMM 与质押</span>
            <span><AppIcon name="wallet" :size="15" /> 非托管签名</span>
          </div>
        </div>

        <aside class="hero-panel" aria-label="链上实时状态面板">
          <div class="panel-top">
            <span class="panel-kicker"><span class="live-dot" /> LIVE NETWORK</span>
            <span class="mono panel-chain">{{ (app.network.networkName || "Sepolia").toUpperCase() }} · {{ app.network.chainId }}</span>
          </div>

          <div class="panel-price">
            <div>
              <span class="panel-label">BOUNTY / mUSDC</span>
              <strong class="panel-price-value nums">{{ price.toFixed(4) }} <small>mUSDC</small></strong>
            </div>
            <span class="panel-delta" :class="priceChange >= 0 ? 'up' : 'down'">
              {{ priceChange >= 0 ? "+" : "" }}{{ priceChange.toFixed(2) }}%
            </span>
          </div>

          <div class="panel-grid">
            <div class="panel-cell">
              <span>最新区块</span>
              <strong class="mono">#{{ data?.sync.lastSyncedBlock || "—" }}</strong>
            </div>
            <div class="panel-cell">
              <span>24h 兑换量</span>
              <strong>{{ volume24h }} <small>mUSDC</small></strong>
            </div>
            <div class="panel-cell">
              <span>已支付赏金</span>
              <strong>{{ formatToken(stats?.workerPaidAmount || "0", 6, 0, true) }} <small>mUSDC</small></strong>
            </div>
            <div class="panel-cell">
              <span>托管中赏金</span>
              <strong>{{ formatToken(stats?.lockedBountyAmount || "0", 6, 0, true) }} <small>mUSDC</small></strong>
            </div>
          </div>

          <div class="panel-events">
            <div class="panel-events-head">
              <span>最近链上事件</span>
              <span class="mono">{{ app.mode === "demo" ? "DEMO DATA" : "INDEXED" }}</span>
            </div>
            <ul v-if="heroEvents.length">
              <li v-for="(e, i) in heroEvents" :key="i">
                <span class="event-dot" />
                <div class="event-body">
                  <div class="event-title">{{ e.title }}</div>
                  <div class="event-meta">
                    <span>{{ e.detail }}</span>
                    <span class="mono">#{{ e.block }}</span>
                    <span>{{ formatRelative(e.time) }}</span>
                  </div>
                </div>
              </li>
            </ul>
            <div v-else class="panel-empty">等待区块索引同步…</div>
          </div>

          <div class="panel-foot">
            <span>托管合约</span>
            <span class="mono">{{ shortAddress(CONTRACTS.BountyEscrow) }}</span>
            <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.BountyEscrow" target="_blank" rel="noopener noreferrer" aria-label="在 Etherscan 查看托管合约">
              <AppIcon name="arrow-up-right" :size="14" />
            </a>
          </div>
        </aside>
      </div>
    </section>

    <div class="container stats-band grid-4">
      <StatCard
        tone="dark"
        label="平台任务总量"
        :value="String(stats?.taskCount ?? '—')"
        unit="个"
        :hint="'其中已完成 ' + (stats?.completedCount ?? 0) + ' 个'"
        icon="briefcase"
      />
      <StatCard
        tone="lime"
        label="已支付赏金"
        :value="formatToken(stats?.workerPaidAmount || '0', 6, 0, true)"
        unit="mUSDC"
        hint="验收通过或仲裁结算后支付给开发者"
        icon="coins"
      />
      <StatCard
        label="托管中赏金"
        :value="formatToken(stats?.lockedBountyAmount || '0', 6, 0, true)"
        unit="mUSDC"
        hint="待领取 / 进行中 / 待审核 / 争议中"
        icon="lock"
      />
      <StatCard
        label="DAO 提案数"
        :value="String(stats?.proposalCount ?? '—')"
        unit="个"
        :hint="'AMM 累计兑换 ' + (stats?.swapCount ?? 0) + ' 次'"
        icon="landmark"
      />
    </div>

    <section class="section">
      <div class="container">
        <SectionHeading
          eyebrow="TASK MARKETPLACE"
          title="最新赏金任务"
          description="赏金由 BountyEscrow 托管，任务状态以链上合约和后端确认索引为准。"
        >
          <template #action>
            <div class="home-tabs">
              <div class="home-seg" role="tablist" aria-label="任务排序">
                <button type="button" role="tab" :aria-selected="homeTaskTab === 'latest'" :class="{ active: homeTaskTab === 'latest' }" @click="homeTaskTab = 'latest'">最新任务</button>
                <button type="button" role="tab" :aria-selected="homeTaskTab === 'hot'" :class="{ active: homeTaskTab === 'hot' }" @click="homeTaskTab = 'hot'">热门任务</button>
              </div>
              <RouterLink to="/tasks" class="link-arrow">查看全部任务 <AppIcon name="arrow-right" :size="16" /></RouterLink>
            </div>
          </template>
        </SectionHeading>

        <div v-if="loading" class="grid-3">
          <div v-for="i in 3" :key="i" class="card card-pad">
            <div class="skeleton" style="width: 35%; height: 24px" />
            <div class="skeleton mt-16" style="width: 85%; height: 22px" />
            <div class="skeleton mt-12" style="width: 100%; height: 42px" />
            <div class="skeleton mt-24" style="width: 50%; height: 30px" />
          </div>
        </div>
        <div v-else-if="error" class="card card-pad">
          <EmptyState icon="alert-circle" title="首页数据加载失败" :description="error">
            <button type="button" class="btn btn-primary btn-sm" @click="load">重试</button>
          </EmptyState>
        </div>
        <div v-else-if="displayTasks.length" class="grid-3">
          <TaskCard v-for="task in displayTasks" :key="task.id" :task="task" />
        </div>
        <EmptyState v-else icon="briefcase" title="还没有已发布的任务" description="连接钱包后发布第一个赏金任务，体验完整托管与验收流程。">
          <RouterLink to="/publish" class="btn btn-accent btn-sm">发布任务</RouterLink>
        </EmptyState>
      </div>
    </section>

    <section class="section-tight">
      <div class="container">
        <SectionHeading
          eyebrow="PROTOCOL & LIQUIDITY"
          title="协议与流动性"
          description="BOUNTY 的价格由 BOUNTY / mUSDC 交易池储备决定，所有兑换与流动性操作都在链上完成。"
        >
          <template #action>
            <RouterLink to="/amm" class="link-arrow">进入 AMM <AppIcon name="arrow-right" :size="16" /></RouterLink>
          </template>
        </SectionHeading>

        <div class="protocol-grid">
          <div class="card pool-card">
            <div class="pool-head">
              <div class="pair">
                <span class="pair-icon"><AppIcon name="coins" :size="19" /></span>
                <div>
                  <div class="pair-name">BOUNTY / mUSDC</div>
                  <div class="pair-sub">恒定乘积 AMM · 0.3% 手续费</div>
                </div>
              </div>
              <span class="chip"><AppIcon name="zap" :size="13" /> 0.3% fee</span>
            </div>

            <div class="pool-price-row">
              <div>
                <span class="pool-label">1 BOUNTY ≈</span>
                <strong class="pool-price nums">{{ price.toFixed(4) }} <small>mUSDC</small></strong>
              </div>
              <span class="pool-delta" :class="priceChange >= 0 ? 'up' : 'down'">
                <AppIcon name="trending-up" :size="14" />
                {{ priceChange >= 0 ? "+" : "" }}{{ priceChange.toFixed(2) }}% / 24h
              </span>
            </div>

            <div class="pool-chart">
              <DataChart v-if="priceHistory.length" :option="priceOption" :height="170" aria-label="BOUNTY 对 mUSDC 价格走势" />
              <div v-else class="pool-chart-empty muted small">等待链上兑换事件生成价格走势…</div>
            </div>

            <div class="pool-stats">
              <div>
                <span>BOUNTY 储备</span>
                <strong class="nums">{{ formatToken(pool?.reserveBounty || "0", 18, 0, true) }}</strong>
              </div>
              <div>
                <span>mUSDC 储备</span>
                <strong class="nums">{{ formatToken(pool?.reserveMusdc || "0", 6, 0, true) }}</strong>
              </div>
              <div>
                <span>24h 兑换量</span>
                <strong class="nums">{{ volume24h }} <small>mUSDC</small></strong>
              </div>
              <div>
                <span>LP 总供应</span>
                <strong class="nums">{{ lpSupply }}</strong>
              </div>
            </div>

            <div class="pool-actions">
              <RouterLink to="/amm" class="btn btn-primary">兑换 BOUNTY <AppIcon name="arrow-left-right" :size="15" /></RouterLink>
              <RouterLink to="/amm?tab=liquidity" class="btn btn-ghost">提供流动性 <AppIcon name="layers" :size="15" /></RouterLink>
            </div>
          </div>

          <div class="card activity-card">
            <div class="activity-head between">
              <div>
                <h3>近 7 日平台活跃</h3>
                <p>新建任务、完成任务与 AMM 兑换次数</p>
              </div>
              <span class="chip"><span class="live-dot" /> {{ app.mode === "demo" ? "演示数据" : "已同步" }}</span>
            </div>
            <DataChart :option="activityOption" :height="268" aria-label="近 7 日平台活跃柱状图" />
            <div class="activity-foot">
              <span><AppIcon name="shield-check" :size="14" /> 状态以链上事件和后端确认数为准</span>
              <RouterLink to="/chain" class="link-arrow">链上数据 <AppIcon name="arrow-right" :size="14" /></RouterLink>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="flow-band">
      <div class="container">
        <SectionHeading
          light
          eyebrow="HOW IT WORKS"
          title="赏金如何流转"
          description="从发布托管到 DAO 仲裁，每一步都有对应的合约状态与事件记录。"
        />
        <div class="flow-grid">
          <div v-for="step in flowSteps" :key="step.no" class="flow-step">
            <div class="flow-top">
              <span class="flow-no mono">{{ step.no }}</span>
              <span class="flow-icon"><AppIcon :name="step.icon" :size="18" /></span>
            </div>
            <h3>{{ step.title }}</h3>
            <p>{{ step.desc }}</p>
          </div>
        </div>
        <div class="flow-closed">
          <div class="flow-track">
            <span class="track-label">任务资产</span>
            <span class="track-chip">MockUSDC</span>
            <AppIcon name="arrow-right" :size="14" />
            <span class="track-chip">BountyEscrow</span>
            <AppIcon name="arrow-right" :size="14" />
            <span class="track-chip accent">开发者赏金</span>
          </div>
          <div class="flow-track">
            <span class="track-label">生态代币</span>
            <span class="track-chip">BOUNTY</span>
            <AppIcon name="arrow-right" :size="14" />
            <span class="track-chip">AMM</span>
            <AppIcon name="arrow-right" :size="14" />
            <span class="track-chip">Staking</span>
            <AppIcon name="arrow-right" :size="14" />
            <span class="track-chip accent">DAO 治理</span>
          </div>
        </div>
        <div class="flow-cta">
          <div>
            <h3>准备好发布你的第一个赏金任务了吗？</h3>
            <p>连接钱包或在演示身份中切换角色，完整走通发布、领取、验收与仲裁流程。</p>
          </div>
          <div class="row row-wrap">
            <RouterLink to="/publish" class="btn btn-accent btn-lg"><AppIcon name="plus" :size="17" /> 发布任务</RouterLink>
            <RouterLink to="/tasks" class="btn btn-on-dark btn-lg">浏览任务大厅 <AppIcon name="arrow-right" :size="17" /></RouterLink>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  background: var(--black);
  color: #fff;
  min-height: 610px;
}
.hero-grid-bg {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(rgba(255, 255, 255, 0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.045) 1px, transparent 1px);
  background-size: 56px 56px;
  mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.9), rgba(0, 0, 0, 0.15));
  pointer-events: none;
}
.hero-inner {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
  align-items: center;
  gap: 48px;
  padding-top: 64px;
  padding-bottom: 86px;
}
.hero-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
  min-width: 0;
}
.hero-title {
  color: #fff;
  font-size: 64px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.02;
}
.hero-tagline {
  font-size: 23px;
  font-weight: 500;
  color: var(--lime-bright);
  line-height: 1.35;
}
.hero-desc {
  max-width: 590px;
  color: rgba(255, 255, 255, 0.66);
  font-size: 15px;
  line-height: 1.75;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.hero-trust {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 8px;
  color: rgba(255, 255, 255, 0.52);
  font-size: 12px;
}
.hero-trust span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.hero-trust .app-icon {
  color: var(--lime);
}
.hero-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
  background: rgba(18, 22, 31, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: var(--radius);
  box-shadow: 0 30px 70px rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(10px);
  min-width: 0;
}
.panel-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.panel-kicker {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.6);
}
.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--lime);
  box-shadow: 0 0 0 4px rgba(132, 204, 22, 0.16);
  animation: livePulse 2s ease infinite;
}
@keyframes livePulse {
  50% {
    box-shadow: 0 0 0 7px rgba(132, 204, 22, 0.05);
  }
}
.panel-chain {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.42);
}
.panel-price {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  flex-wrap: wrap;
}
.panel-label {
  display: block;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.48);
  margin-bottom: 3px;
}
.panel-price-value {
  font-size: 30px;
  font-weight: 600;
  color: #fff;
  line-height: 1.15;
}
.panel-price-value small {
  font-size: 12px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.48);
}
.panel-delta {
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.panel-delta.up {
  background: rgba(132, 204, 22, 0.18);
  color: var(--lime-bright);
}
.panel-delta.down {
  background: rgba(248, 113, 113, 0.16);
  color: #FCA5A5;
}
.panel-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 7px;
  overflow: hidden;
}
.panel-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  background: rgba(18, 22, 31, 0.96);
}
.panel-cell span {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.44);
}
.panel-cell strong {
  font-size: 13px;
  font-weight: 600;
  color: #fff;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.panel-cell small {
  font-size: 10px;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.42);
}
.panel-events-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  margin-bottom: 8px;
}
.panel-events ul {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.panel-events li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.event-dot {
  width: 5px;
  height: 5px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--lime);
  flex: none;
}
.event-body {
  min-width: 0;
  flex: 1;
}
.event-title {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.86);
  font-weight: 500;
}
.event-meta {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 1px;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.4);
}
.panel-empty {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  padding: 14px 0;
}
.panel-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 11px;
  border-top: 1px solid rgba(255, 255, 255, 0.09);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.42);
}
.panel-foot a:hover {
  color: var(--lime-bright);
}
.stats-band {
  position: relative;
  z-index: 3;
  margin-top: -44px;
}
.stats-band :deep(.stat-card) {
  height: 100%;
  box-shadow: 0 12px 30px rgba(17, 24, 39, 0.08);
}
.home-tabs {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.home-seg {
  display: inline-flex;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
}
.home-seg button {
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12px;
}
.home-seg button.active {
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}
.protocol-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 20px;
  align-items: stretch;
}
.pool-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px;
  min-width: 0;
}
.pool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pair {
  display: flex;
  align-items: center;
  gap: 11px;
}
.pair-icon {
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 9px;
  background: var(--ink);
  color: var(--lime-bright);
  flex: none;
}
.pair-name {
  font-size: 16px;
  font-weight: 600;
}
.pair-sub {
  font-size: 12px;
  color: var(--ink-3);
}
.pool-price-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pool-label {
  display: block;
  font-size: 11px;
  color: var(--ink-3);
}
.pool-price {
  font-size: 32px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.15;
}
.pool-price small {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-3);
}
.pool-delta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.pool-delta.up {
  background: var(--lime-soft);
  color: var(--lime-ink);
}
.pool-delta.down {
  background: var(--danger-soft);
  color: var(--danger);
}
.pool-chart {
  min-height: 170px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
  padding: 6px 8px 0;
}
.pool-chart-empty {
  display: grid;
  place-items: center;
  height: 170px;
}
.pool-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.pool-stats > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 7px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.pool-stats span {
  font-size: 11px;
  color: var(--ink-3);
}
.pool-stats strong {
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.pool-stats small {
  font-size: 10px;
  color: var(--ink-3);
  font-weight: 400;
}
.pool-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: auto;
}
.activity-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 22px;
  min-width: 0;
}
.activity-head h3 {
  font-size: 16px;
  font-weight: 600;
}
.activity-head p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
}
.activity-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 12px;
  color: var(--ink-3);
}
.activity-foot span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.activity-foot .app-icon {
  color: var(--lime-strong);
}
.flow-band {
  padding: 66px 0;
  background: var(--black);
  color: #fff;
}
.flow-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
}
.flow-step {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 20px;
  background: var(--black-2);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: var(--radius);
}
.flow-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.flow-no {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.38);
  letter-spacing: 0.06em;
}
.flow-icon {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: rgba(132, 204, 22, 0.14);
  color: var(--lime-bright);
}
.flow-step h3 {
  color: #fff;
  font-size: 16px;
  font-weight: 600;
}
.flow-step p {
  color: rgba(255, 255, 255, 0.56);
  font-size: 12px;
  line-height: 1.65;
}
.flow-closed {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 24px;
  padding: 16px 18px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.03);
}
.flow-track {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.34);
}
.track-label {
  min-width: 62px;
  color: rgba(255, 255, 255, 0.46);
  font-size: 11px;
}
.track-chip {
  padding: 4px 9px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.82);
  font-family: var(--font-mono);
  font-size: 11px;
}
.track-chip.accent {
  background: var(--lime);
  color: var(--lime-ink);
  font-weight: 600;
}
.flow-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  margin-top: 32px;
  padding-top: 28px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}
.flow-cta h3 {
  color: #fff;
  font-size: 22px;
  font-weight: 600;
}
.flow-cta p {
  margin-top: 5px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.52);
}
@media (max-width: 1020px) {
  .hero-inner {
    grid-template-columns: minmax(0, 1fr);
    gap: 34px;
    padding-top: 50px;
  }
  .hero-panel {
    max-width: 620px;
  }
  .hero-title {
    font-size: 54px;
  }
  .protocol-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .flow-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 720px) {
  .hero {
    min-height: 0;
  }
  .hero-inner {
    padding-top: 38px;
    padding-bottom: 70px;
  }
  .hero-title {
    font-size: 42px;
  }
  .hero-tagline {
    font-size: 19px;
  }
  .hero-desc {
    font-size: 14px;
  }
  .hero-actions .btn {
    width: 100%;
  }
  .hero-actions {
    width: 100%;
  }
  .stats-band {
    margin-top: -36px;
  }
  .flow-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .flow-band {
    padding: 46px 0;
  }
  .flow-cta h3 {
    font-size: 19px;
  }
  .flow-cta .btn {
    width: 100%;
  }
  .flow-cta .row {
    width: 100%;
  }
}
@media (max-width: 480px) {
  .panel-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .pool-stats {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
