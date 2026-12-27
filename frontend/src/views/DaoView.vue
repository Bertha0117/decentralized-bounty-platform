<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AddressChip from "@/components/AddressChip.vue";
import AppIcon from "@/components/AppIcon.vue";
import EmptyState from "@/components/EmptyState.vue";
import PageHeader from "@/components/PageHeader.vue";
import ProposalFormModal from "@/components/ProposalFormModal.vue";
import ProposalStateBadge from "@/components/ProposalStateBadge.vue";
import StatCard from "@/components/StatCard.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useToastStore } from "@/stores/toast";
import { useWalletStore } from "@/stores/wallet";
import type { Proposal, ProposalInput, Task, VoteSupport } from "@/types";
import { formatDateTimeShort, formatToken, formatRelative, parseToken, shortAddress } from "@/utils/format";
import { VOTE_LABEL } from "@/utils/task";

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const wallet = useWalletStore();
const toast = useToastStore();

const loading = ref(true);
const error = ref("");
const proposals = ref<Proposal[]>([]);
const chainTasks = ref<Task[]>([]);
const voting = ref({ delegate: "", votes: "0", proposalThreshold: "100000000000000000000", meetsCurrentProposalThreshold: false, asOfBlock: 0 });
const proposalModalOpen = ref(false);
const filter = ref<"all" | "active" | "executable" | "ended">("all");
const delegateInput = ref("");
const delegating = ref(false);
const busyId = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [list, power, chain] = await Promise.all([
      repository.getProposals(),
      repository.getVotingPower().catch(() => null),
      repository.getChainData().catch(() => ({ tasks: [] as Task[] })),
    ]);
    proposals.value = list;
    chainTasks.value = chain.tasks || [];
    if (power) voting.value = power;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载 DAO 数据失败";
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await load();
  if (route.query.propose) {
    if (wallet.isAuthenticated) proposalModalOpen.value = true;
    else wallet.openModal(route.fullPath);
  }
});
watch(() => app.mode, load);
watch(() => wallet.address, load);

const activeCount = computed(() => proposals.value.filter((p) => p.state === "Active" || p.state === "Pending").length);
const executableCount = computed(() => proposals.value.filter((p) => p.state === "Succeeded" || p.state === "Queued").length);

const filteredProposals = computed(() => {
  if (filter.value === "active") return proposals.value.filter((p) => p.state === "Active" || p.state === "Pending");
  if (filter.value === "executable") return proposals.value.filter((p) => p.state === "Succeeded" || p.state === "Queued");
  if (filter.value === "ended") return proposals.value.filter((p) => ["Executed", "Defeated", "Canceled", "Expired"].includes(p.state));
  return proposals.value;
});

const disputedTasks = computed(() => {
  return chainTasks.value.filter((t) => {
    if (t.chainStatus !== "Disputed") return false;
    const hasOpen = proposals.value.some(
      (p) =>
        t.chainTaskId != null &&
        p.dispute?.taskId === t.chainTaskId &&
        (p.state === "Active" || p.state === "Pending" || p.state === "Succeeded" || p.state === "Queued")
    );
    return !hasOpen;
  });
});

const filterItems = computed(() => [
  { key: "all" as const, label: "全部", count: proposals.value.length },
  { key: "active" as const, label: "进行中", count: activeCount.value },
  { key: "executable" as const, label: "可执行", count: executableCount.value },
  { key: "ended" as const, label: "已结束", count: proposals.value.filter((p) => ["Executed", "Defeated", "Canceled", "Expired"].includes(p.state)).length },
]);

function votesOf(p: Proposal) {
  const forV = Number(formatToken(p.forVotes, 18, 0).replace(/,/g, ""));
  const againstV = Number(formatToken(p.againstVotes, 18, 0).replace(/,/g, ""));
  const abstainV = Number(formatToken(p.abstainVotes, 18, 0).replace(/,/g, ""));
  const total = forV + againstV + abstainV;
  return {
    forPct: total > 0 ? (forV / total) * 100 : 0,
    againstPct: total > 0 ? (againstV / total) * 100 : 0,
    abstainPct: total > 0 ? (abstainV / total) * 100 : 0,
    total,
    quorumPct: Number(p.quorum) > 0 ? Math.min(100, (total / Number(formatToken(p.quorum, 18, 0).replace(/,/g, ""))) * 100) : 0,
  };
}

function hasVoted(p: Proposal): VoteSupport | null {
  if (!wallet.address) return null;
  const found = p.votes.find(
    (v) => String(v.voter || "").toLowerCase() === wallet.address!.toLowerCase()
  );
  return found ? found.support : null;
}

async function doDelegate(addr: string) {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  const target = addr.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(target)) {
    toast.warning("地址格式不正确", "请输入 0x 开头的 40 位十六进制地址");
    return;
  }
  delegating.value = true;
  try {
    const res = await repository.delegate(target);
    if (res.ok) {
      delegateInput.value = "";
      await load();
    }
  } finally {
    delegating.value = false;
  }
}

async function executeProposal(p: Proposal) {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  busyId.value = p.id;
  try {
    const res = await repository.executeProposal(p);
    if (res.ok) await load();
  } finally {
    busyId.value = null;
  }
}

async function onCreateProposal(input: ProposalInput) {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  proposalModalOpen.value = false;
  const res = await repository.createProposal(input);
  if (res.ok) {
    const outcome = res.result as { proposalId?: string } | undefined;
    if (outcome?.proposalId) await router.push("/dao/" + outcome.proposalId);
    else await load();
  }
}

function openProposalModal() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  proposalModalOpen.value = true;
}

const governanceSteps = [
  { no: "01", title: "委托票权", desc: "持有 BOUNTY 并通过 BountyToken.delegate 委托给自己或他人，票权按区块快照生效。" },
  { no: "02", title: "发起提案", desc: "达到 100 BOUNTY 提案门槛后，调用 Governor.propose / proposeDisputeResolution。" },
  { no: "03", title: "投票", desc: "BOUNTY 持有者投票支持、反对或弃权；法定票数为总供应量的 4%。" },
  { no: "04", title: "执行与结算", desc: "提案通过后调用 execute，由 Governor 调用 BountyEscrow.resolveDispute 完成分账。" },
];
</script>

<template>
  <div class="container page">
    <PageHeader
      eyebrow="DAO GOVERNANCE"
      title="DAO 治理与仲裁"
      description="BOUNTY 持有者通过委托获得票权，对争议仲裁与社区提案进行投票；通过的提案由 Governor 执行并触发托管赏金结算。"
    >
      <template #actions>
        <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.BountyGovernor" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">
          <AppIcon name="external-link" :size="14" /> Governor 合约
        </a>
        <button type="button" class="btn btn-accent" @click="openProposalModal">
          <AppIcon name="plus" :size="16" /> 发起提案
        </button>
      </template>
    </PageHeader>

    <div class="grid-4">
      <StatCard tone="dark" label="我的投票权" :value="formatToken(voting.votes, 18, 0, true)" unit="BOUNTY" :hint="voting.meetsCurrentProposalThreshold ? '已达到提案门槛' : '达到 100 BOUNTY 可发起提案'" icon="landmark" />
      <StatCard label="提案门槛" value="100" unit="BOUNTY" hint="已委托票权达到门槛即可提案" icon="target" />
      <StatCard label="进行中提案" :value="String(activeCount)" unit="个" hint="含投票中与待开始" icon="activity" />
      <StatCard tone="lime" label="可执行提案" :value="String(executableCount)" unit="个" hint="已通过，等待调用 execute" icon="scale" />
    </div>

    <div class="dao-top mt-24">
      <section class="card card-pad delegate-card">
        <div class="between">
          <div>
            <h2 class="block-title">投票权委托</h2>
            <p class="block-sub">投票权来自 BountyToken / ERC20Votes；当前委托地址：</p>
          </div>
          <span class="badge" :class="voting.meetsCurrentProposalThreshold ? 'tone-success badge-dot' : 'tone-neutral badge-dot'">
            {{ voting.meetsCurrentProposalThreshold ? "可发起提案" : "票权不足" }}
          </span>
        </div>
        <div class="delegate-current mt-12">
          <div>
            <span>当前委托</span>
            <AddressChip v-if="voting.delegate" :address="voting.delegate" />
            <span v-else class="muted">未连接钱包</span>
          </div>
          <div class="delegate-votes">
            <span>有效票权</span>
            <strong class="nums">{{ formatToken(voting.votes, 18, 2) }} <small>BOUNTY</small></strong>
          </div>
        </div>
        <div class="delegate-form mt-16">
          <div class="input-group grow">
            <input v-model="delegateInput" class="input" placeholder="输入被委托人地址 0x…" aria-label="被委托人地址" />
          </div>
          <button type="button" class="btn btn-ghost" :disabled="delegating || !wallet.isAuthenticated || !delegateInput.trim()" @click="doDelegate(delegateInput)">
            <AppIcon name="send" :size="15" /> 委托
          </button>
          <button type="button" class="btn btn-primary" :disabled="delegating || !wallet.isAuthenticated" @click="doDelegate(wallet.address || '')">
            <AppIcon name="user" :size="15" /> 委托给自己
          </button>
        </div>
        <p v-if="!wallet.isAuthenticated" class="small muted mt-8">连接钱包或选择演示身份后委托。演示身份“周予”拥有 20,600 BOUNTY 票权。</p>
      </section>

      <section class="card card-pad governance-card">
        <h2 class="block-title">治理流程</h2>
        <div class="gov-steps">
          <div v-for="s in governanceSteps" :key="s.no" class="gov-step">
            <span class="gov-no mono">{{ s.no }}</span>
            <div><strong>{{ s.title }}</strong><p>{{ s.desc }}</p></div>
          </div>
        </div>
      </section>
    </div>

    <section class="proposal-section mt-24">
      <div class="between section-bar">
        <div class="proposal-filters">
          <button v-for="f in filterItems" :key="f.key" type="button" class="filter-pill" :class="{ active: filter === f.key }" @click="filter = f.key">
            {{ f.label }} <span class="filter-count">{{ f.count }}</span>
          </button>
        </div>
        <span class="small muted">共 {{ proposals.length }} 个提案 · 数据源 {{ app.modeLabel }}</span>
      </div>

      <EmptyState v-if="error" icon="alert-circle" title="提案列表加载失败" :description="error">
        <button type="button" class="btn btn-primary btn-sm" @click="load">重试</button>
      </EmptyState>

      <div v-else-if="loading" class="stack mt-16">
        <div v-for="i in 3" :key="i" class="card card-pad"><div class="skeleton" style="width: 100%; height: 120px" /></div>
      </div>

      <EmptyState v-else-if="!filteredProposals.length" icon="landmark" title="没有符合条件的提案" description="切换筛选条件，或在任务争议中发起新的仲裁提案。">
        <button type="button" class="btn btn-primary btn-sm" @click="openProposalModal">发起提案</button>
      </EmptyState>

      <div v-else class="proposal-list mt-16">
        <article v-for="p in filteredProposals" :key="p.id" class="card proposal-card">
          <div class="proposal-main">
            <div class="proposal-top">
              <span class="proposal-id mono">#{{ p.id }}</span>
              <ProposalStateBadge :state="p.state" />
              <span v-if="p.dispute" class="badge tone-danger badge-dot">争议仲裁</span>
              <span v-if="p.dispute" class="small muted">任务 #{{ p.dispute.taskId }} · 开发者 {{ (p.dispute.workerBps / 100).toFixed(0) }}%</span>
              <span v-if="hasVoted(p)" class="badge tone-lime"><AppIcon name="check" :size="11" /> 你已投 {{ VOTE_LABEL[hasVoted(p)!] }}</span>
            </div>
            <h3 class="proposal-title">{{ p.title }}</h3>
            <p class="proposal-desc">{{ p.description }}</p>
            <div class="proposal-meta">
              <span class="row"><AppIcon name="user" :size="13" /> 提案人 <AddressChip :address="p.proposer" compact :show-copy="false" /></span>
              <span><AppIcon name="calendar" :size="13" /> {{ formatDateTimeShort(p.createdAt) }} · {{ formatRelative(p.createdAt) }}</span>
              <span class="mono">快照 #{{ p.snapshotBlock }} · 截止 #{{ p.deadlineBlock }}</span>
            </div>
          </div>

          <div class="proposal-side">
            <div class="vote-bar" :title="'支持 ' + formatToken(p.forVotes, 18, 0) + ' / 反对 ' + formatToken(p.againstVotes, 18, 0) + ' / 弃权 ' + formatToken(p.abstainVotes, 18, 0) + ' BOUNTY'">
              <span class="vote-for" :style="{ width: votesOf(p).forPct + '%' }" />
              <span class="vote-against" :style="{ width: votesOf(p).againstPct + '%' }" />
              <span class="vote-abstain" :style="{ width: votesOf(p).abstainPct + '%' }" />
            </div>
            <div class="vote-legend">
              <span><i class="dot for" /> 支持 <strong class="nums">{{ formatToken(p.forVotes, 18, 0, true) }}</strong></span>
              <span><i class="dot against" /> 反对 <strong class="nums">{{ formatToken(p.againstVotes, 18, 0, true) }}</strong></span>
              <span><i class="dot abstain" /> 弃权 <strong class="nums">{{ formatToken(p.abstainVotes, 18, 0, true) }}</strong></span>
            </div>
            <div class="quorum-row">
              <span class="small muted">法定票数进度（4%）</span>
              <span class="mono small">{{ votesOf(p).quorumPct.toFixed(1) }}%</span>
            </div>
            <div class="progress"><div class="progress-bar" :class="{ lime: votesOf(p).quorumPct >= 100 }" :style="{ width: votesOf(p).quorumPct + '%' }" /></div>
            <div class="proposal-actions">
              <RouterLink :to="'/dao/' + p.id" class="btn btn-soft btn-sm">{{ p.state === "Active" ? "查看并投票" : "查看详情" }} <AppIcon name="arrow-right" :size="14" /></RouterLink>
              <button v-if="p.state === 'Succeeded' || p.state === 'Queued'" type="button" class="btn btn-accent btn-sm" :disabled="busyId === p.id" @click="executeProposal(p)">
                <AppIcon :name="busyId === p.id ? 'loader' : 'scale'" :size="14" :spin="busyId === p.id" /> {{ busyId === p.id ? "执行中…" : "执行提案" }}
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>

    <ProposalFormModal v-model="proposalModalOpen" :disputed-tasks="disputedTasks" @submit="onCreateProposal" />
  </div>
</template>

<style scoped>
.block-title {
  font-size: 16px;
  font-weight: 600;
}
.block-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.5;
}
.dao-top {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 20px;
  align-items: start;
}
.delegate-card,
.governance-card {
  display: flex;
  flex-direction: column;
}
.delegate-current {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  flex-wrap: wrap;
}
.delegate-current > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: var(--ink-3);
}
.delegate-votes {
  align-items: flex-end;
}
.delegate-votes strong {
  font-size: 20px;
  font-weight: 600;
  color: var(--ink);
}
.delegate-votes small {
  font-size: 10px;
  color: var(--ink-3);
  font-weight: 400;
}
.delegate-form {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.delegate-form .grow {
  min-width: 200px;
}
.gov-steps {
  display: flex;
  flex-direction: column;
  gap: 13px;
  margin-top: 10px;
}
.gov-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.gov-no {
  font-size: 10px;
  color: var(--ink-4);
  padding-top: 2px;
  flex: none;
}
.gov-step strong {
  font-size: 13px;
  font-weight: 600;
}
.gov-step p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
}
.section-bar {
  flex-wrap: wrap;
}
.proposal-filters {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink-3);
  font-size: 13px;
}
.filter-pill:hover {
  border-color: var(--ink);
  color: var(--ink);
}
.filter-pill.active {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
  font-weight: 500;
}
.filter-count {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--surface-3);
  color: var(--ink-2);
  font-size: 10px;
  font-weight: 600;
}
.filter-pill.active .filter-count {
  background: rgba(255, 255, 255, 0.16);
  color: #fff;
}
.proposal-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.proposal-card {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 22px;
  padding: 20px;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.proposal-card > * {
  min-width: 0;
}
.proposal-main {
  min-width: 0;
  overflow: hidden;
}
.proposal-card:hover {
  border-color: var(--ink);
  box-shadow: var(--shadow-md);
}
.proposal-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.proposal-id {
  display: block;
  max-width: 100%;
  font-size: 12px;
  color: var(--ink-3);
  overflow-wrap: anywhere;
  word-break: break-all;
}
.proposal-title {
  margin-top: 9px;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.proposal-desc {
  margin-top: 6px;
  font-size: 13px;
  color: var(--ink-3);
  line-height: 1.65;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.proposal-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 12px;
  font-size: 11px;
  color: var(--ink-3);
  min-width: 0;
}
.proposal-meta > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
}
.proposal-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: center;
  min-width: 0;
  overflow: hidden;
}
.vote-bar {
  display: flex;
  height: 8px;
  border-radius: 999px;
  background: var(--surface-3);
  overflow: hidden;
}
.vote-for {
  background: var(--lime-strong);
}
.vote-against {
  background: var(--ink);
}
.vote-abstain {
  background: #C7C9C4;
}
.vote-legend {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--ink-3);
}
.vote-legend span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.vote-legend strong {
  color: var(--ink);
  font-weight: 600;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.dot.for {
  background: var(--lime-strong);
}
.dot.against {
  background: var(--ink);
}
.dot.abstain {
  background: #C7C9C4;
}
.quorum-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 3px;
}
.proposal-actions {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 6px;
}
@media (max-width: 900px) {
  .dao-top {
    grid-template-columns: minmax(0, 1fr);
  }
  .proposal-card {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
}
@media (max-width: 640px) {
  .delegate-form {
    flex-direction: column;
    align-items: stretch;
  }
  .delegate-form .btn {
    width: 100%;
  }
  .proposal-card {
    padding: 16px;
  }
}
</style>
