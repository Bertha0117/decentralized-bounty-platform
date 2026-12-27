<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AddressChip from "@/components/AddressChip.vue";
import AppIcon from "@/components/AppIcon.vue";
import CategoryBadge from "@/components/CategoryBadge.vue";
import DataChart from "@/components/DataChart.vue";
import EmptyState from "@/components/EmptyState.vue";
import ProposalStateBadge from "@/components/ProposalStateBadge.vue";
import StatCard from "@/components/StatCard.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TxHash from "@/components/TxHash.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useDemoStore } from "@/stores/demo";
import { useToastStore } from "@/stores/toast";
import { useWalletStore } from "@/stores/wallet";
import type { Proposal, Task, TransactionRecord, VoteSupport } from "@/types";
import { barChartOption, donutChartOption, lineChartOption } from "@/utils/charts";
import { formatDate, formatDateTime, formatDateTimeShort, formatRelative, formatToken, shortAddress, toNumber } from "@/utils/format";
import { TASK_STATUS_META, VOTE_LABEL } from "@/utils/task";

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const wallet = useWalletStore();
const toast = useToastStore();
const demo = useDemoStore();

type TabKey = "overview" | "assets" | "tasks" | "tx" | "staking" | "dao" | "settings";
const tabs: { key: TabKey; label: string; icon: string }[] = [
  { key: "overview", label: "概览", icon: "activity" },
  { key: "assets", label: "资产", icon: "wallet" },
  { key: "tasks", label: "我的任务", icon: "briefcase" },
  { key: "tx", label: "交易记录", icon: "history" },
  { key: "staking", label: "质押记录", icon: "lock" },
  { key: "dao", label: "DAO 记录", icon: "landmark" },
  { key: "settings", label: "资料设置", icon: "settings" },
];

const activeTab = ref<TabKey>("overview");
const taskSubTab = ref<"published" | "claimed">("published");
const txFilter = ref<"all" | "CONFIRMED" | "PENDING" | "FAILED">("all");
const loading = ref(true);
const error = ref("");

const profileData = ref<Awaited<ReturnType<typeof repository.getProfileData>> | null>(null);
const assets = ref<Awaited<ReturnType<typeof repository.getAssetsData>> | null>(null);
const stakingData = ref<Awaited<ReturnType<typeof repository.getStakingData>> | null>(null);

const editNickname = ref("");
const editBio = ref("");
const avatarDataUrl = ref<string | undefined>(undefined);
const avatarFile = ref<File | null>(null);
const avatarRemoved = ref(false);
const savingProfile = ref(false);

function tabFromQuery(): TabKey {
  const q = String(route.query.tab || "overview") as TabKey;
  return tabs.some((t) => t.key === q) ? q : "overview";
}

async function load() {
  loading.value = true;
  error.value = "";
  let loaded = false;
  try {
    const pd = await repository.getProfileData();
    profileData.value = pd;
    editNickname.value = pd.profile.nickname;
    editBio.value = pd.profile.bio;
    avatarDataUrl.value = pd.profile.avatarDataUrl;
    avatarFile.value = null;
    avatarRemoved.value = false;
    loaded = true;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载个人中心失败";
  } finally {
    loading.value = false;
  }
  if (!loaded) return;
  void Promise.all([
    repository.getAssetsData().then((value) => (assets.value = value)).catch(() => null),
    repository.getStakingData().then((value) => (stakingData.value = value)).catch(() => null),
    repository
      .getVotingPower()
      .then((power) => {
        if (profileData.value) profileData.value.votingPower = power.votes;
      })
      .catch(() => null),
    repository
      .getAvatarDataUrl(profileData.value?.profile.avatarFileId)
      .then((value) => {
        if (value && !avatarFile.value && !avatarRemoved.value) {
          avatarDataUrl.value = value;
          if (profileData.value) profileData.value.profile.avatarDataUrl = value;
        }
      })
      .catch(() => null),
  ]);
}

function setTab(key: TabKey) {
  activeTab.value = key;
  router.replace({ path: "/me", query: key === "overview" ? {} : { tab: key } });
}

onMounted(() => {
  activeTab.value = tabFromQuery();
  load();
});
watch(() => route.query.tab, () => (activeTab.value = tabFromQuery()));
watch(() => app.mode, load);
watch(() => wallet.address, load);

const address = computed(() => wallet.address || "");
const persona = computed(() => profileData.value?.persona || null);
const profile = computed(() => profileData.value?.profile || null);
const avatarInitial = computed(() => (profile.value?.nickname || persona.value?.initials || "B").slice(0, 1));
const avatarTone = computed(() => persona.value?.tone || "#374151");

const allTasks = computed(() => profileData.value?.tasks || []);
const stakingHistory = computed(
  () => stakingData.value?.history || profileData.value?.stakingHistory || []
);
const publishedTasks = computed(() => allTasks.value.filter((t) => t.publisher.toLowerCase() === address.value.toLowerCase() && t.recordStatus === "PUBLISHED"));
const draftTasks = computed(() => allTasks.value.filter((t) => t.publisher.toLowerCase() === address.value.toLowerCase() && t.recordStatus === "DRAFT"));
const claimedTasks = computed(() => allTasks.value.filter((t) => t.worker && t.worker.toLowerCase() === address.value.toLowerCase()));
const completedAsWorker = computed(() => claimedTasks.value.filter((t) => t.chainStatus === "Completed" || t.chainStatus === "Resolved"));

const executedProposals = computed(() => (profileData.value?.proposals || []).filter((p) => p.state === "Executed" && p.dispute));

const totalEarned = computed(() => {
  let sum = 0n;
  for (const t of claimedTasks.value) {
    const bounty = BigInt(t.bountyAmount || "0");
    if (t.chainStatus === "Completed") sum += bounty;
    else if (t.chainStatus === "Resolved") {
      const p = executedProposals.value.find(
        (x) => t.chainTaskId != null && x.dispute?.taskId === t.chainTaskId
      );
      const bps = p?.dispute?.workerBps ?? 6000;
      sum += (bounty * BigInt(bps)) / 10000n;
    }
  }
  return sum.toString();
});

const myVoteRecords = computed(() => {
  const rows: { proposal: Proposal; support: VoteSupport; weight: string }[] = [];
  if (!address.value) return rows;
  for (const p of profileData.value?.proposals || []) {
    for (const v of p.votes) {
      if (String(v.voter || "").toLowerCase() === address.value.toLowerCase()) {
        rows.push({ proposal: p, support: v.support, weight: v.weight });
      }
    }
  }
  return rows;
});

const proposalsTouched = computed(() => {
  if (!address.value) return [] as Proposal[];
  const addr = address.value.toLowerCase();
  return (profileData.value?.proposals || []).filter(
    (p) =>
      String(p.proposer || "").toLowerCase() === addr ||
      p.votes.some((v) => String(v.voter || "").toLowerCase() === addr)
  );
});

// Charts
const taskStatusItems = computed(() => {
  const counts: Record<string, number> = {};
  for (const t of allTasks.value) {
    const key = t.recordStatus === "DRAFT" ? "草稿" : TASK_STATUS_META[t.chainStatus || "Open"]?.label || "其他";
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts).map(([name, value]) => ({ name, value }));
});

const taskStatusOption = computed(() =>
  donutChartOption(
    taskStatusItems.value.length ? taskStatusItems.value : [{ name: "暂无任务", value: 1, color: "#E5E7EB" }],
    String(allTasks.value.length),
    "参与任务"
  )
);

const activity = computed(() => profileData.value?.activity || []);
const activityLabels = computed(() => activity.value.slice(-14).map((p) => p.date.slice(5)));
const paidSeries = computed(() => activity.value.slice(-14).map((p) => toNumber(p.workerPaidAmount, 6)));
const bountyLineOption = computed(() =>
  lineChartOption(activityLabels.value, [{ name: "支付赏金（mUSDC）", data: paidSeries.value, color: "#65A30D", area: true }], "mUSDC")
);

const mySwaps = computed(() => profileData.value?.swaps || []);
const swapVolumeOption = computed(() => {
  const map = new Map<string, number>();
  for (const s of mySwaps.value) {
    const day = s.time.slice(5, 10);
    const value = s.tokenIn === "mUSDC" ? toNumber(s.amountIn, 6) : toNumber(s.amountOut, 6);
    map.set(day, (map.get(day) || 0) + value);
  }
  const labels = Array.from(map.keys()).sort();
  return barChartOption(labels, [{ name: "AMM 兑换量（mUSDC）", data: labels.map((l) => Number((map.get(l) || 0).toFixed(2))), color: "#111827" }], "mUSDC");
});

const voteDonutOption = computed(() => {
  const sums: Record<VoteSupport, number> = { for: 0, against: 0, abstain: 0 };
  for (const r of myVoteRecords.value) sums[r.support] += toNumber(r.weight, 18);
  const items = [
    { name: "支持", value: sums.for, color: "#65A30D" },
    { name: "反对", value: sums.against, color: "#111827" },
    { name: "弃权", value: sums.abstain, color: "#C7C9C4" },
  ].filter((i) => i.value > 0);
  return donutChartOption(items.length ? items : [{ name: "暂无投票", value: 1, color: "#E5E7EB" }], String(myVoteRecords.value.length), "次投票");
});

const stakingYieldOption = computed(() => {
  const earned = Number(formatToken(stakingData.value?.position.earned || "0", 18, 2).replace(/,/g, ""));
  const labels: string[] = [];
  const data: number[] = [];
  for (let i = 0; i < 30; i += 1) {
    const d = new Date(Date.now() - (29 - i) * 86400_000);
    labels.push(String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"));
    data.push(Number((earned * Math.pow(i / 29, 1.25)).toFixed(2)));
  }
  return lineChartOption(labels, [{ name: "累计收益（BOUNTY）", data, color: "#65A30D", area: true }], "BOUNTY");
});

const hasStakingYield = computed(() => BigInt(stakingData.value?.position.earned || "0") > 0n);

// Assets
const lpPrice = computed(() => {
  const supply = toNumber(demo.pool.lpTotalSupply, 18);
  if (supply <= 0) return 0;
  return (toNumber(demo.pool.reserveMusdc, 6) + toNumber(demo.pool.reserveBounty, 18) * 0.82) / supply;
});
const tokenCards = computed(() => {
  const tokens = assets.value?.tokens || [];
  const priceMap: Record<string, number> = { mUSDC: 1, BOUNTY: 0.82, WETH: 3200, LP: lpPrice.value };
  return tokens.map((t) => {
    const human = toNumber(t.balance, t.decimals);
    const price = priceMap[t.symbol] || 0;
    return {
      ...t,
      human,
      value: human * price,
      icon: t.symbol === "mUSDC" ? "coins" : t.symbol === "BOUNTY" ? "hexagon" : t.symbol === "LP" ? "layers" : "wallet",
      tone: t.symbol === "mUSDC" ? "tone-info" : t.symbol === "BOUNTY" ? "tone-lime" : "tone-neutral",
    };
  });
});
const nativeValue = computed(() => toNumber(assets.value?.nativeBalance || "0", 18) * 3200);
const totalAssetValue = computed(() => tokenCards.value.reduce((sum, t) => sum + t.value, 0) + nativeValue.value);

const txList = computed(() => {
  const list = profileData.value?.transactions || [];
  if (txFilter.value === "all") return list;
  return list.filter((t) => t.status === txFilter.value);
});

function actionLabel(action: string): string {
  const map: Record<string, string> = {
    CREATE: "发布任务",
    CLAIM: "领取任务",
    SUBMIT: "提交成果",
    APPROVE: "验收支付",
    CLAIM_AFTER_REVIEW: "领取到期赏金",
    CANCEL: "取消任务",
    REFUND_EXPIRED: "过期退款",
    OPEN_DISPUTE: "发起争议",
    SWAP: "代币兑换",
    ADD_LIQUIDITY: "添加流动性",
    REMOVE_LIQUIDITY: "移除流动性",
    WRAP: "包装 WETH",
    UNWRAP: "赎回 WETH",
    STAKE: "质押",
    UNSTAKE: "解除质押",
    CLAIM_REWARD: "领取收益",
    DELEGATE: "委托票权",
    VOTE: "DAO 投票",
    PROPOSE: "发起提案",
    EXECUTE: "执行提案",
  };
  return map[action] || action;
}

function txStatusTone(status: string): string {
  return status === "CONFIRMED" ? "tone-success" : status === "PENDING" ? "tone-warning" : "tone-danger";
}

function supportTone(support: string): string {
  return support === "for" ? "tone-lime" : support === "against" ? "tone-danger" : "tone-neutral";
}

const stakingKindMeta: Record<string, { label: string; tone: string; sign: string }> = {
  stake: { label: "质押", tone: "lime", sign: "+" },
  unstake: { label: "解除质押", tone: "neutral", sign: "−" },
  claim: { label: "领取收益", tone: "success", sign: "+" },
  fund: { label: "奖励注资", tone: "info", sign: "+" },
};

// Profile settings
function onAvatarChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    toast.warning("头像过大", "请选择 2 MiB 以内的图片（演示模式使用本地预览）");
    return;
  }
  avatarFile.value = file;
  avatarRemoved.value = false;
  const reader = new FileReader();
  reader.onload = () => {
    avatarDataUrl.value = String(reader.result || "");
    toast.info("头像已选择", "保存资料后生效");
  };
  reader.readAsDataURL(file);
}

function removeAvatar() {
  avatarDataUrl.value = undefined;
  avatarFile.value = null;
  avatarRemoved.value = true;
}

function resetProfileForm() {
  editNickname.value = profile.value?.nickname || "";
  editBio.value = profile.value?.bio || "";
  avatarDataUrl.value = profile.value?.avatarDataUrl;
  avatarFile.value = null;
  avatarRemoved.value = false;
}

async function saveProfile() {
  if (!editNickname.value.trim()) {
    toast.warning("请填写昵称", "昵称长度为 1 至 32 个字符");
    return;
  }
  if (editNickname.value.trim().length > 32) {
    toast.warning("昵称过长", "昵称最多 32 个字符");
    return;
  }
  if (editBio.value.trim().length > 500) {
    toast.warning("简介过长", "简介最多 500 个字符");
    return;
  }
  savingProfile.value = true;
  try {
    await repository.updateProfile({
      nickname: editNickname.value.trim(),
      bio: editBio.value.trim(),
      avatarDataUrl: avatarDataUrl.value,
      avatarFile: avatarFile.value || undefined,
      removeAvatar: avatarRemoved.value,
    });
    await load();
  } catch (e) {
    toast.error("保存失败", e instanceof Error ? e.message : String(e));
  } finally {
    savingProfile.value = false;
  }
}

function logout() {
  wallet.logout();
  router.push("/");
}

const contractLinks = [
  { name: "BountyEscrow", address: CONTRACTS.BountyEscrow },
  { name: "MockUSDC", address: CONTRACTS.MockUSDC },
  { name: "BountyToken", address: CONTRACTS.BountyToken },
  { name: "AMMRouter", address: CONTRACTS.AMMRouter },
  { name: "Staking", address: CONTRACTS.Staking },
  { name: "BountyGovernor", address: CONTRACTS.BountyGovernor },
];
</script>

<template>
  <div class="container page">
    <div v-if="loading" class="stack">
      <div class="card card-pad"><div class="skeleton" style="width: 100%; height: 130px" /></div>
      <div class="grid-4">
        <div v-for="i in 4" :key="i" class="card card-pad"><div class="skeleton" style="width: 100%; height: 80px" /></div>
      </div>
    </div>

    <EmptyState v-else-if="error || !profileData" icon="alert-circle" title="个人中心加载失败" :description="error">
      <button type="button" class="btn btn-primary btn-sm" @click="load">重试</button>
    </EmptyState>

    <template v-else>
      <section class="profile-header card">
        <div class="profile-main">
          <span class="profile-avatar" :style="{ background: avatarDataUrl ? 'transparent' : avatarTone }">
            <img v-if="avatarDataUrl" :src="avatarDataUrl" alt="头像" />
            <template v-else>{{ avatarInitial }}</template>
          </span>
          <div class="profile-info">
            <div class="row row-wrap">
              <h1 class="profile-name">{{ profile?.nickname || wallet.displayName }}</h1>
              <span class="badge tone-dark">{{ wallet.roleLabel }}</span>
              <span class="badge tone-lime badge-dot">已连接</span>
            </div>
            <div class="profile-meta">
              <AddressChip :address="address" />
              <span><AppIcon name="calendar" :size="14" /> {{ formatDate(profile?.joinedAt || new Date()) }} 加入</span>
              <span v-if="persona"><AppIcon name="sparkles" :size="14" /> 演示身份 · {{ persona.tagline }}</span>
            </div>
            <p class="profile-bio">{{ profile?.bio || "这个人很低调，还没有填写简介。" }}</p>
          </div>
        </div>
        <div class="profile-actions">
          <RouterLink to="/publish" class="btn btn-primary"><AppIcon name="plus" :size="15" /> 发布任务</RouterLink>
          <button type="button" class="btn btn-ghost" @click="setTab('settings')"><AppIcon name="edit" :size="15" /> 编辑资料</button>
          <button type="button" class="btn btn-ghost" @click="logout"><AppIcon name="logout" :size="15" /> 退出</button>
        </div>
      </section>

      <div class="tabs profile-tabs mt-24">
        <button v-for="t in tabs" :key="t.key" type="button" class="tab" :class="{ active: activeTab === t.key }" @click="setTab(t.key)">
          <AppIcon :name="t.icon" :size="15" /> {{ t.label }}
        </button>
      </div>

      <!-- Overview -->
      <div v-if="activeTab === 'overview'" class="mt-24">
        <div class="grid-4">
          <StatCard label="我发布的任务" :value="String(publishedTasks.length)" unit="个" :hint="draftTasks.length ? '另有 ' + draftTasks.length + ' 个草稿' : '已发布到链上的任务'" icon="briefcase" />
          <StatCard label="我领取并完成" :value="String(completedAsWorker.length)" unit="个" :hint="'共领取 ' + claimedTasks.length + ' 个任务'" icon="check-circle" />
          <StatCard tone="lime" label="累计获得赏金" :value="formatToken(totalEarned, 6, 2, true)" unit="mUSDC" hint="正常验收与仲裁结算合计" icon="coins" />
          <StatCard tone="dark" label="当前投票权" :value="formatToken(profileData.votingPower, 18, 0, true)" unit="BOUNTY" hint="来自当前委托与余额快照" icon="landmark" />
        </div>

        <div class="charts-grid mt-24">
          <section class="card card-pad">
            <div class="between">
              <div><h3 class="chart-title">任务状态分布</h3><p class="chart-sub">我发布或领取的全部任务</p></div>
              <AppIcon name="pie-chart" :size="18" class="chart-icon" />
            </div>
            <DataChart :option="taskStatusOption" :height="250" aria-label="个人任务状态分布" />
          </section>

          <section class="card card-pad">
            <div class="between">
              <div><h3 class="chart-title">赏金支付趋势</h3><p class="chart-sub">近 14 日平台支付赏金（mUSDC）</p></div>
              <AppIcon name="trending-up" :size="18" class="chart-icon" />
            </div>
            <DataChart :option="bountyLineOption" :height="250" aria-label="近 14 日赏金支付趋势" />
          </section>

          <section class="card card-pad">
            <div class="between">
              <div><h3 class="chart-title">AMM 交易量变化</h3><p class="chart-sub">我的 BOUNTY / mUSDC 兑换量</p></div>
              <AppIcon name="bar-chart" :size="18" class="chart-icon" />
            </div>
            <DataChart v-if="mySwaps.length" :option="swapVolumeOption" :height="240" aria-label="AMM 兑换量柱状图" />
            <EmptyState v-else icon="arrow-left-right" title="还没有 AMM 兑换记录" description="到 AMM 页面用 mUSDC 兑换 BOUNTY 后，这里会展示交易量变化。">
              <RouterLink to="/amm" class="btn btn-soft btn-sm">去兑换</RouterLink>
            </EmptyState>
          </section>

          <section class="card card-pad">
            <div class="between">
              <div><h3 class="chart-title">对 DAO 提案的投票</h3><p class="chart-sub">按支持 / 反对 / 弃权汇总票权</p></div>
              <AppIcon name="landmark" :size="18" class="chart-icon" />
            </div>
            <DataChart :option="voteDonutOption" :height="240" aria-label="DAO 投票分布" />
          </section>

          <section class="card card-pad chart-wide">
            <div class="between">
              <div><h3 class="chart-title">质押收益曲线</h3><p class="chart-sub">当前头寸近 30 日累计收益（BOUNTY）</p></div>
              <AppIcon name="trending-up" :size="18" class="chart-icon" />
            </div>
            <DataChart v-if="hasStakingYield" :option="stakingYieldOption" :height="230" aria-label="质押收益曲线" />
            <EmptyState v-else icon="lock" title="暂无质押收益" description="到质押页面质押 BOUNTY，累计收益后可查看走势。">
              <RouterLink to="/staking" class="btn btn-soft btn-sm">去质押</RouterLink>
            </EmptyState>
          </section>
        </div>

        <section class="card card-pad mt-24">
          <div class="between">
            <h3 class="chart-title">最近动态</h3>
            <RouterLink to="/chain" class="link-arrow small">链上数据 <AppIcon name="arrow-right" :size="14" /></RouterLink>
          </div>
          <div v-if="profileData.transactions.length" class="activity-list mt-12">
            <div v-for="t in profileData.transactions.slice(0, 6)" :key="t.id" class="activity-row">
              <span class="activity-icon"><AppIcon name="activity" :size="15" /></span>
              <div class="activity-body">
                <strong>{{ t.title }}</strong>
                <span>{{ actionLabel(t.action) }} · {{ formatDateTimeShort(t.time) }} · {{ formatRelative(t.time) }}</span>
              </div>
              <span class="badge" :class="txStatusTone(t.status)">{{ t.status }}</span>
              <TxHash :hash="t.txHash" :link="!app.isDemo" />
            </div>
          </div>
          <EmptyState v-else icon="history" title="还没有平台动态" description="发布、领取、兑换或投票后，这里会显示最近活动。" />
        </section>
      </div>

      <!-- Assets -->
      <div v-else-if="activeTab === 'assets'" class="mt-24">
        <div class="asset-total card card-pad">
          <div>
            <span class="small muted">资产估值（演示口径）</span>
            <strong class="asset-total-value nums">≈ {{ totalAssetValue.toFixed(2) }} <small>mUSDC</small></strong>
            <span class="small muted">ETH 按 3,200 mUSDC、BOUNTY 按 0.82 mUSDC 估算，仅作界面演示</span>
          </div>
          <div class="row row-wrap">
            <RouterLink to="/amm" class="btn btn-primary"><AppIcon name="arrow-left-right" :size="15" /> 去兑换</RouterLink>
            <RouterLink to="/staking" class="btn btn-accent"><AppIcon name="lock" :size="15" /> 去质押</RouterLink>
          </div>
        </div>

        <div class="asset-grid mt-16">
          <div class="card asset-card">
            <div class="between">
              <div class="row"><span class="asset-icon eth"><AppIcon name="hexagon" :size="19" /></span><div><strong>ETH</strong><span class="small muted">原生余额</span></div></div>
              <span class="badge tone-neutral">Sepolia</span>
            </div>
            <strong class="asset-value nums">{{ formatToken(assets?.nativeBalance || "0", 18, 4) }} <small>ETH</small></strong>
            <span class="small muted">≈ {{ nativeValue.toFixed(2) }} mUSDC</span>
          </div>
          <div v-for="t in tokenCards" :key="t.symbol" class="card asset-card">
            <div class="between">
              <div class="row"><span class="asset-icon" :class="t.symbol.toLowerCase()"><AppIcon :name="t.icon" :size="19" /></span><div><strong>{{ t.symbol }}</strong><span class="small muted">{{ t.name }}</span></div></div>
              <span class="badge" :class="t.tone">{{ t.decimals }} decimals</span>
            </div>
            <strong class="asset-value nums">{{ formatToken(t.balance, t.decimals, 4) }} <small>{{ t.symbol }}</small></strong>
            <span class="small muted">≈ {{ t.value.toFixed(2) }} mUSDC</span>
          </div>
        </div>

        <section class="card card-pad mt-24">
          <h3 class="chart-title">平台合约地址</h3>
          <div class="contract-grid mt-12">
            <div v-for="c in contractLinks" :key="c.name" class="contract-row">
              <span>{{ c.name }}</span>
              <a class="mono link" :href="ETHERSCAN_BASE + '/address/' + c.address" target="_blank" rel="noopener noreferrer">{{ shortAddress(c.address, 6, 4) }} ↗</a>
            </div>
          </div>
        </section>
      </div>

      <!-- Tasks -->
      <div v-else-if="activeTab === 'tasks'" class="mt-24">
        <div class="between">
          <div class="segmented">
            <button type="button" class="segment" :class="{ active: taskSubTab === 'published' }" @click="taskSubTab = 'published'"><AppIcon name="briefcase" :size="14" /> 我发布的 ({{ publishedTasks.length }})</button>
            <button type="button" class="segment" :class="{ active: taskSubTab === 'claimed' }" @click="taskSubTab = 'claimed'"><AppIcon name="target" :size="14" /> 我领取的 ({{ claimedTasks.length }})</button>
          </div>
          <RouterLink to="/publish" class="btn btn-primary btn-sm"><AppIcon name="plus" :size="14" /> 发布新任务</RouterLink>
        </div>

        <div v-if="taskSubTab === 'published' && draftTasks.length" class="draft-strip mt-16">
          <span class="small muted"><AppIcon name="file" :size="14" /> 草稿（{{ draftTasks.length }}）</span>
          <RouterLink v-for="d in draftTasks" :key="d.id" :to="'/tasks/' + d.id" class="chip"><AppIcon name="edit" :size="12" /> {{ d.title }}</RouterLink>
        </div>

        <div class="mt-16">
          <div v-if="(taskSubTab === 'published' ? publishedTasks : claimedTasks).length" class="stack">
            <RouterLink v-for="t in taskSubTab === 'published' ? publishedTasks : claimedTasks" :key="t.id" :to="'/tasks/' + t.id" class="card my-task-row">
              <div class="my-task-main">
                <div class="row row-wrap"><CategoryBadge :category="t.category" /><StatusBadge :status="t.chainStatus" /><span class="mono small muted">#{{ t.id }}</span></div>
                <h3>{{ t.title }}</h3>
                <p>{{ t.description }}</p>
              </div>
              <div class="my-task-side">
                <strong class="nums">{{ formatToken(t.bountyAmount, 6, 2, true) }} <small>mUSDC</small></strong>
                <span class="small muted">{{ t.worker ? "领取者 " + shortAddress(t.worker) : "尚未领取" }}</span>
                <span class="small muted">截止 {{ formatDateTimeShort(t.deadline) }}</span>
              </div>
            </RouterLink>
          </div>
          <EmptyState v-else icon="briefcase" title="这里还没有任务" :description="taskSubTab === 'published' ? '发布第一个赏金任务，或切换身份查看其他角色。' : '到任务大厅领取一个任务，开始赚取 mUSDC 赏金。'">
            <RouterLink :to="taskSubTab === 'published' ? '/publish' : '/tasks'" class="btn btn-primary btn-sm">{{ taskSubTab === "published" ? "发布任务" : "去任务大厅" }}</RouterLink>
          </EmptyState>
        </div>
      </div>

      <!-- Transactions -->
      <div v-else-if="activeTab === 'tx'" class="mt-24">
        <section class="card history-card">
          <div class="between">
            <div><h3 class="chart-title">交易记录</h3><p class="chart-sub">任务登记、AMM、质押与治理交易（不含授权交易）</p></div>
            <div class="row row-wrap">
              <button v-for="f in [{ k: 'all', l: '全部' }, { k: 'CONFIRMED', l: '已确认' }, { k: 'PENDING', l: 'PENDING' }, { k: 'FAILED', l: '失败' }]" :key="f.k" type="button" class="filter-pill" :class="{ active: txFilter === f.k }" @click="txFilter = f.k as any">{{ f.l }}</button>
            </div>
          </div>
          <div v-if="txList.length" class="table-wrap mt-16">
            <table class="data-table">
              <thead><tr><th>操作</th><th>说明</th><th>状态</th><th>区块</th><th>交易哈希</th><th>时间</th></tr></thead>
              <tbody>
                <tr v-for="t in txList" :key="t.id">
                  <td><span class="badge tone-dark">{{ actionLabel(t.action) }}</span></td>
                  <td><strong>{{ t.title }}</strong><div v-if="t.detail" class="small muted">{{ t.detail }}</div></td>
                  <td><span class="badge badge-dot" :class="txStatusTone(t.status)">{{ t.status }}</span></td>
                  <td class="mono">{{ t.blockNumber ? "#" + t.blockNumber : "—" }}</td>
                  <td><TxHash :hash="t.txHash" :link="!app.isDemo" /></td>
                  <td class="small muted nowrap">{{ formatDateTimeShort(t.time) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <EmptyState v-else icon="history" title="没有符合条件的交易" description="发起任务、兑换、质押或投票后，交易记录会出现在这里。" />
        </section>
      </div>

      <!-- Staking -->
      <div v-else-if="activeTab === 'staking'" class="mt-24">
        <div class="grid-4">
          <StatCard label="已质押 BOUNTY" :value="formatToken(stakingData?.position.staked || '0', 18, 2)" unit="BOUNTY" hint="Staking 合约中的本金" icon="lock" />
          <StatCard tone="lime" label="累计收益" :value="formatToken(stakingData?.position.earned || '0', 18, 2)" unit="BOUNTY" hint="可调用 claim() 领取" icon="gift" />
          <StatCard label="质押天数" :value="String(Math.floor((stakingData?.position.duration || 0) / 86400))" unit="天" hint="当前头寸持续时间" icon="clock" />
          <StatCard label="协议 APR" :value="((stakingData?.pool.aprBps || 0) / 100).toFixed(2)" unit="%" hint="按当前 aprBps 计算" icon="trending-up" />
        </div>
        <section class="card history-card mt-16">
          <div class="between">
            <div><h3 class="chart-title">质押历史</h3><p class="chart-sub">质押、解除质押与领取收益记录</p></div>
            <RouterLink to="/staking" class="btn btn-primary btn-sm"><AppIcon name="lock" :size="14" /> 去质押</RouterLink>
          </div>
          <div v-if="stakingHistory.length" class="table-wrap mt-16">
            <table class="data-table">
              <thead><tr><th>类型</th><th>数量</th><th>交易哈希</th><th>时间</th></tr></thead>
              <tbody>
                <tr v-for="h in stakingHistory" :key="h.id">
                  <td><span class="badge" :class="'tone-' + (stakingKindMeta[h.kind]?.tone || 'neutral')">{{ stakingKindMeta[h.kind]?.label || h.kind }}</span></td>
                  <td class="mono"><strong>{{ stakingKindMeta[h.kind]?.sign === "−" ? "−" : "+" }}{{ formatToken(h.amount, 18, 2) }} BOUNTY</strong></td>
                  <td><TxHash :hash="h.txHash" :link="!app.isDemo" /></td>
                  <td class="small muted nowrap">{{ formatDateTimeShort(h.time) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <EmptyState v-else icon="lock" title="还没有质押记录" description="质押 BOUNTY 后可以在这里查看历史记录。"><RouterLink to="/staking" class="btn btn-primary btn-sm">去质押</RouterLink></EmptyState>
        </section>
      </div>

      <!-- DAO -->
      <div v-else-if="activeTab === 'dao'" class="mt-24">
        <div class="between mb-16">
          <div><h3 class="chart-title">我的 DAO 记录</h3><p class="chart-sub">我发起或参与投票的提案</p></div>
          <RouterLink to="/dao" class="btn btn-primary btn-sm"><AppIcon name="landmark" :size="14" /> 进入 DAO 治理</RouterLink>
        </div>
        <div v-if="proposalsTouched.length" class="stack">
          <RouterLink v-for="p in proposalsTouched" :key="p.id" :to="'/dao/' + p.id" class="card dao-record">
            <div class="dao-record-main">
              <div class="row row-wrap">
                <span class="mono small muted">#{{ p.id }}</span>
                <ProposalStateBadge :state="p.state" />
                <span v-if="p.proposer.toLowerCase() === address.toLowerCase()" class="badge tone-dark">我发起的提案</span>
                <span v-for="v in p.votes.filter((x) => String(x.voter || '').toLowerCase() === address.toLowerCase())" :key="v.txHash" class="badge" :class="supportTone(v.support)">我投了{{ VOTE_LABEL[v.support] }} · {{ formatToken(v.weight, 18, 0, true) }} BOUNTY</span>
              </div>
              <h4>{{ p.title }}</h4>
              <p>{{ p.description }}</p>
            </div>
            <AppIcon name="chevron-right" :size="17" />
          </RouterLink>
        </div>
        <EmptyState v-else icon="landmark" title="还没有 DAO 记录" description="切换为“周予”演示身份参与一次投票，或到 DAO 页面发起提案。">
          <RouterLink to="/dao" class="btn btn-primary btn-sm">去 DAO 页面</RouterLink>
        </EmptyState>
      </div>

      <!-- Settings -->
      <div v-else class="mt-24">
        <div class="settings-grid">
          <section class="card card-pad">
            <h3 class="chart-title">个人资料</h3>
            <p class="chart-sub">资料保存在 Spring Boot 后端 MySQL；演示模式保存在本地浏览器。</p>
            <div class="avatar-edit mt-16">
              <span class="profile-avatar large" :style="{ background: avatarDataUrl ? 'transparent' : avatarTone }">
                <img v-if="avatarDataUrl" :src="avatarDataUrl" alt="头像预览" />
                <template v-else>{{ avatarInitial }}</template>
              </span>
              <div class="avatar-actions">
                <label class="btn btn-ghost btn-sm">
                  <AppIcon name="upload" :size="14" /> 更换头像
                  <input type="file" accept="image/png,image/jpeg" class="hidden-input" @change="onAvatarChange" />
                </label>
                <button v-if="avatarDataUrl" type="button" class="btn btn-ghost btn-sm" @click="removeAvatar"><AppIcon name="trash" :size="14" /> 移除</button>
                <span class="small muted">PNG / JPEG，2 MiB 以内</span>
              </div>
            </div>

            <div class="stack mt-16">
              <div class="field">
                <label class="label" for="edit-nick">昵称 <span class="hint">{{ editNickname.length }} / 32</span></label>
                <input id="edit-nick" v-model="editNickname" class="input" maxlength="32" placeholder="1 至 32 个字符" />
              </div>
              <div class="field">
                <label class="label" for="edit-bio">个人简介 <span class="hint">{{ editBio.length }} / 500</span></label>
                <textarea id="edit-bio" v-model="editBio" class="textarea" maxlength="500" placeholder="介绍一下你自己，最多 500 个字符" />
              </div>
              <div class="field">
                <span class="label">钱包地址</span>
                <div class="readonly-address"><AddressChip :address="address" /><span class="small muted">钱包地址由签名登录确定，不可修改</span></div>
              </div>
              <div class="row row-wrap">
                <button type="button" class="btn btn-primary" :disabled="savingProfile" @click="saveProfile">
                  <AppIcon :name="savingProfile ? 'loader' : 'check'" :size="15" :spin="savingProfile" /> {{ savingProfile ? "正在保存…" : "保存资料" }}
                </button>
                <button type="button" class="btn btn-ghost" @click="resetProfileForm">还原</button>
              </div>
            </div>
          </section>

          <section class="card card-pad">
            <h3 class="chart-title">账户信息</h3>
            <dl class="info-list mt-16">
              <div><dt>连接方式</dt><dd>{{ wallet.isDemoPersona ? "演示身份（本地）" : "MetaMask + JWT" }}</dd></div>
              <div><dt>演示身份</dt><dd>{{ persona ? persona.name + " · " + persona.role : "无" }}</dd></div>
              <div><dt>数据源</dt><dd><span class="badge" :class="app.mode === 'live' ? 'tone-success badge-dot' : 'tone-warning badge-dot'">{{ app.modeLabel }}</span></dd></div>
              <div><dt>后端接口</dt><dd class="mono">{{ app.mode === "live" ? "http://localhost:8080/api" : "演示数据（localStorage）" }}</dd></div>
              <div><dt>钱包地址</dt><dd class="mono">{{ shortAddress(address, 8, 6) }}</dd></div>
              <div><dt>JWT 有效期</dt><dd>2 小时，过期或钱包切换后需重新签名</dd></div>
            </dl>
            <div class="wallet-note mt-16">
              <AppIcon name="shield-check" :size="16" />
              <span>前端不保存私钥；JWT 只用于链下接口认证，链上交易仍需 MetaMask 签名。</span>
            </div>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.profile-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  padding: 24px;
  flex-wrap: wrap;
}
.profile-main {
  display: flex;
  align-items: flex-start;
  gap: 18px;
  min-width: 0;
  flex: 1;
}
.profile-avatar {
  display: inline-grid;
  place-items: center;
  width: 76px;
  height: 76px;
  border-radius: 18px;
  color: #fff;
  font-size: 30px;
  font-weight: 600;
  flex: none;
  overflow: hidden;
}
.profile-avatar.large {
  width: 84px;
  height: 84px;
  border-radius: 20px;
}
.profile-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.profile-info {
  min-width: 0;
}
.profile-name {
  font-size: 26px;
  font-weight: 600;
}
.profile-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 8px;
  font-size: 12px;
  color: var(--ink-3);
}
.profile-meta > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.profile-bio {
  margin-top: 8px;
  max-width: 620px;
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.65;
}
.profile-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.profile-tabs {
  overflow-x: auto;
}
.charts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.chart-wide {
  grid-column: 1 / -1;
}
.chart-title {
  font-size: 15px;
  font-weight: 600;
}
.chart-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
}
.chart-icon {
  color: var(--ink-4);
}
.activity-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.activity-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}
.activity-row:last-child {
  border-bottom: 0;
}
.activity-icon {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--ink-2);
  flex: none;
}
.activity-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 160px;
}
.activity-body strong {
  font-size: 13px;
  font-weight: 500;
}
.activity-body span {
  font-size: 11px;
  color: var(--ink-3);
}
.asset-total {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}
.asset-total > div:first-child {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.asset-total-value {
  font-size: 32px;
  font-weight: 600;
  line-height: 1.15;
}
.asset-total-value small {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-3);
}
.asset-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.asset-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;
}
.asset-icon {
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--ink);
}
.asset-icon.musdc {
  background: var(--info-soft);
  color: var(--info);
  border-color: #BAE6FD;
}
.asset-icon.bounty {
  background: var(--lime-soft);
  color: var(--lime-ink);
  border-color: #D7EFA7;
}
.asset-icon.lp {
  background: var(--surface-3);
}
.asset-card .row strong {
  display: block;
  font-size: 14px;
  font-weight: 600;
}
.asset-value {
  font-size: 22px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.asset-value small {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-3);
}
.contract-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.contract-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--surface-2);
  font-size: 12px;
}
.contract-row span {
  color: var(--ink-3);
}
.segmented {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border-radius: 9px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.segment {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-3);
  font-size: 13px;
}
.segment.active {
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}
.draft-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: 8px;
  background: var(--surface-2);
}
.my-task-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.my-task-row:hover {
  border-color: var(--ink);
  box-shadow: var(--shadow-md);
}
.my-task-main {
  min-width: 0;
  flex: 1;
}
.my-task-main h3 {
  margin-top: 7px;
  font-size: 16px;
  font-weight: 600;
}
.my-task-main p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--ink-3);
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.my-task-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex: none;
}
.my-task-side strong {
  font-size: 19px;
  font-weight: 600;
}
.my-task-side small {
  font-size: 11px;
  color: var(--ink-3);
  font-weight: 500;
}
.history-card {
  padding: 22px;
}
.filter-pill {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink-3);
  font-size: 12px;
}
.filter-pill.active {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
  font-weight: 500;
}
.dao-record {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.dao-record:hover {
  border-color: var(--ink);
  box-shadow: var(--shadow-md);
}
.dao-record-main {
  min-width: 0;
}
.dao-record h4 {
  margin-top: 7px;
  font-size: 15px;
  font-weight: 600;
}
.dao-record p {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ink-3);
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 20px;
  align-items: start;
}
.avatar-edit {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.avatar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.hidden-input {
  display: none;
}
.readonly-address {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.info-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
}
.info-list > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
}
.info-list dt {
  color: var(--ink-3);
  flex: none;
}
.info-list dd {
  margin: 0;
  color: var(--ink);
  text-align: right;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.wallet-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 8px;
  background: var(--lime-soft);
  color: var(--lime-ink);
  font-size: 12px;
  line-height: 1.5;
}
@media (max-width: 1020px) {
  .asset-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .settings-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .profile-header {
    padding: 18px;
  }
  .profile-avatar {
    width: 58px;
    height: 58px;
    font-size: 22px;
  }
  .profile-name {
    font-size: 22px;
  }
  .charts-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .asset-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .contract-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .my-task-row {
    flex-direction: column;
    align-items: flex-start;
  }
  .my-task-side {
    align-items: flex-start;
  }
  .history-card {
    padding: 16px;
  }
}
</style>
