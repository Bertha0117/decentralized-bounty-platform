<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import AddressChip from "@/components/AddressChip.vue";
import AppIcon from "@/components/AppIcon.vue";
import EmptyState from "@/components/EmptyState.vue";
import PageHeader from "@/components/PageHeader.vue";
import StatCard from "@/components/StatCard.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TxHash from "@/components/TxHash.vue";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useToastStore } from "@/stores/toast";
import type { ChainEvent, Task, TransactionRecord } from "@/types";
import { formatDateTime, formatDateTimeShort, formatRelative, formatToken, shortAddress } from "@/utils/format";

const app = useAppStore();
const toast = useToastStore();

const loading = ref(true);
const syncing = ref(false);
const error = ref("");
const activeTab = ref<"events" | "tasks" | "transactions">("events");
const data = ref<{
  sync: typeof app.sync;
  tasks: Task[];
  events: ChainEvent[];
  transactions: TransactionRecord[];
} | null>(null);
const eventType = ref("");
const eventQuery = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  try {
    data.value = await repository.getChainData();
    if (data.value) data.value.sync = app.sync;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载链上数据失败";
  } finally {
    loading.value = false;
  }
}

async function refresh() {
  syncing.value = true;
  try {
    await app.refreshSync();
    await load();
    toast.success("同步状态已刷新", "区块 #" + app.sync.lastSyncedBlock + " · " + (app.sync.caughtUp ? "已追平" : "同步中"));
  } finally {
    syncing.value = false;
  }
}

onMounted(load);
watch(() => app.mode, load);

const sync = computed(() => data.value?.sync || app.sync);
const events = computed(() => data.value?.events || []);
const tasks = computed(() => data.value?.tasks || []);
const transactions = computed(() => data.value?.transactions || []);
const eventTypes = computed(() => Array.from(new Set(events.value.map((e) => e.event))).sort());

const filteredEvents = computed(() => {
  const q = eventQuery.value.trim().toLowerCase();
  return events.value.filter((e) => {
    if (eventType.value && e.event !== eventType.value) return false;
    if (!q) return true;
    return (
      e.event.toLowerCase().includes(q) ||
      (e.txHash || "").toLowerCase().includes(q) ||
      (e.actor || "").toLowerCase().includes(q) ||
      String(e.chainTaskId ?? "").includes(q) ||
      String(e.proposalId ?? "").includes(q) ||
      (e.contract || "").toLowerCase().includes(q)
    );
  });
});

function eventTone(event: string): string {
  if (event === "TaskCreated" || event === "VoteCast" || event === "ProposalCreated") return "tone-lime";
  if (event === "TaskClaimed") return "tone-info";
  if (event === "WorkSubmitted") return "tone-warning";
  if (event === "TaskCompleted") return "tone-success";
  if (event === "DisputeOpened") return "tone-danger";
  if (event === "DisputeResolved") return "tone-dark";
  return "tone-neutral";
}

function eventText(e: ChainEvent): string {
  if (e.event === "DisputeResolved") return "任务 #" + (e.chainTaskId ?? "?") + " 已按仲裁比例结算";
  if (e.event === "VoteCast") return "提案 #" + (e.proposalId ?? "?") + " · " + String(e.data?.support ?? "");
  if (e.chainTaskId) return "任务 #" + e.chainTaskId;
  if (e.proposalId) return "提案 #" + e.proposalId;
  return typeof e.data?.detail === "string" ? e.data.detail : "—";
}

const lastSuccess = computed(() => (sync.value.lastSuccessAt ? formatDateTime(sync.value.lastSuccessAt) : "—"));

function taskLinkId(t: Task): string | null {
  const id = t.offchainTaskId ?? (app.isDemo ? t.id : null);
  return id && id !== "0" ? id : null;
}
</script>

<template>
  <div class="container page">
    <PageHeader
      eyebrow="ON-CHAIN DATA"
      title="链上数据"
      description="查看后端索引的区块同步状态、规范链事件、链上任务和交易登记。事件以确认区块为准，并支持重组恢复。"
    >
      <template #actions>
        <span class="chip"><span class="mode-dot" :class="{ live: app.mode === 'live' }" />{{ app.modeLabel }}</span>
        <button type="button" class="btn btn-primary" :disabled="syncing || loading" @click="refresh">
          <AppIcon :name="syncing ? 'loader' : 'refresh'" :size="15" :spin="syncing" /> {{ syncing ? "同步中…" : "刷新同步" }}
        </button>
      </template>
    </PageHeader>

    <div class="grid-4">
      <StatCard :tone="sync.caughtUp ? 'lime' : 'light'" label="同步状态" :value="sync.caughtUp ? '已追平' : '同步中'" :hint="sync.enabled ? '事件索引器运行中' : '索引器未启用'" icon="activity" :delta="sync.lastError ? '异常' : '正常'" :delta-tone="sync.lastError ? 'down' : 'up'" />
      <StatCard tone="dark" label="最新同步区块" :value="'#' + sync.lastSyncedBlock" :hint="'链头 #' + sync.observedHead" icon="blocks" />
      <StatCard label="确认数要求" :value="String(sync.confirmationsRequired)" unit="个区块" :hint="'部署起始区块 #' + sync.deploymentBlock" icon="shield-check" />
      <StatCard label="已索引事件" :value="String(events.length)" unit="条" :hint="'链上任务 ' + tasks.length + ' 个 · 登记 ' + transactions.length + ' 条'" icon="database" />
    </div>

    <div v-if="!sync.caughtUp || sync.lastError" class="sync-warning mt-16" role="alert">
      <AppIcon name="alert-triangle" :size="16" />
      <span>{{ sync.lastError ? "索引器最近一次同步异常：" + sync.lastError : "索引器正在追赶链头，当前区块 #" + sync.lastSyncedBlock + " / #" + sync.observedHead + "，空列表不代表链上没有记录。" }}</span>
    </div>
    <div v-else class="sync-good mt-16">
      <AppIcon name="check-circle" :size="16" />
      <span>索引已追平链头：区块 #{{ sync.lastSyncedBlock }}，需要 {{ sync.confirmationsRequired }} 个确认，最近成功同步于 {{ lastSuccess }}。</span>
      <span v-if="app.isDemo" class="badge tone-warning">演示数据</span>
    </div>

    <div class="tabs mt-24">
      <button type="button" class="tab" :class="{ active: activeTab === 'events' }" @click="activeTab = 'events'"><AppIcon name="activity" :size="15" /> 事件日志 <span class="tab-count">{{ events.length }}</span></button>
      <button type="button" class="tab" :class="{ active: activeTab === 'tasks' }" @click="activeTab = 'tasks'"><AppIcon name="blocks" :size="15" /> 链上任务 <span class="tab-count">{{ tasks.length }}</span></button>
      <button type="button" class="tab" :class="{ active: activeTab === 'transactions' }" @click="activeTab = 'transactions'"><AppIcon name="history" :size="15" /> 交易登记 <span class="tab-count">{{ transactions.length }}</span></button>
    </div>

    <EmptyState v-if="error" class="mt-24" icon="alert-circle" title="链上数据加载失败" :description="error">
      <button type="button" class="btn btn-primary btn-sm" @click="load">重试</button>
    </EmptyState>

    <div v-else-if="loading" class="card card-pad mt-24"><div class="skeleton" style="width: 100%; height: 280px" /></div>

    <template v-else>
      <!-- Events -->
      <section v-if="activeTab === 'events'" class="card chain-card mt-16">
        <div class="chain-toolbar">
          <div class="search-box">
            <AppIcon name="search" :size="16" />
            <input v-model="eventQuery" class="search-input" type="search" placeholder="搜索事件、合约、txHash、地址、任务或提案编号…" aria-label="搜索链上事件" />
          </div>
          <select v-model="eventType" class="select filter-select" aria-label="按事件类型筛选">
            <option value="">全部事件</option>
            <option v-for="t in eventTypes" :key="t" :value="t">{{ t }}</option>
          </select>
          <span class="small muted">{{ filteredEvents.length }} / {{ events.length }} 条</span>
        </div>

        <div v-if="filteredEvents.length" class="event-list">
          <div v-for="e in filteredEvents" :key="e.id" class="event-row">
            <div class="event-left">
              <span class="badge" :class="eventTone(e.event)">{{ e.event }}</span>
              <span class="small muted">{{ e.contract }}</span>
              <span v-if="e.chainTaskId" class="badge tone-neutral">任务 #{{ e.chainTaskId }}</span>
              <span v-if="e.proposalId" class="badge tone-neutral">提案 #{{ e.proposalId }}</span>
            </div>
            <div class="event-mid">
              <strong>{{ eventText(e) }}</strong>
              <div class="event-sub">
                <span class="mono">区块 #{{ e.blockNumber }}</span>
                <span class="mono">log {{ e.logIndex }}</span>
                <span><AddressChip v-if="e.actor" :address="e.actor" compact :show-copy="false" /></span>
              </div>
            </div>
            <div class="event-right">
              <TxHash :hash="e.txHash" :link="!app.isDemo" />
              <span class="small muted">{{ formatDateTimeShort(Number(e.blockTime) * 1000) }} · {{ formatRelative(Number(e.blockTime) * 1000) }}</span>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="activity" title="没有符合条件的事件" description="调整事件类型或搜索关键词后重试。" />
      </section>

      <!-- Chain tasks -->
      <section v-else-if="activeTab === 'tasks'" class="card chain-card mt-16">
        <div v-if="tasks.length" class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>链上 ID</th><th>任务</th><th>发布者</th><th>领取者</th><th>状态</th><th class="num">赏金（mUSDC）</th><th>截止时间</th><th>同步</th></tr>
            </thead>
            <tbody>
              <tr v-for="t in tasks" :key="t.id">
                <td class="mono"><strong>#{{ t.chainTaskId }}</strong></td>
                <td>
                  <RouterLink v-if="taskLinkId(t)" :to="'/tasks/' + taskLinkId(t)" class="link-arrow">{{ t.title }}</RouterLink>
                  <template v-else><strong>{{ t.title }}</strong> <span class="badge tone-neutral">仅链上</span></template>
                  <div class="small muted">#{{ t.id }} · {{ t.category }}</div>
                </td>
                <td><AddressChip :address="t.publisher" compact /></td>
                <td><AddressChip v-if="t.worker" :address="t.worker" compact /><span v-else class="muted">—</span></td>
                <td><StatusBadge :status="t.chainStatus" /></td>
                <td class="num mono">{{ formatToken(t.bountyAmount, 6, 2, true) }}</td>
                <td class="small muted nowrap">{{ formatDateTime(t.deadline) }}</td>
                <td><span class="badge" :class="t.syncStatus === 'CONFIRMED' ? 'tone-success badge-dot' : 'tone-warning badge-dot'">{{ t.syncStatus }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <EmptyState v-else icon="blocks" title="还没有链上任务" description="发布任务并等待确认后，链上任务会出现在这里。" />
      </section>

      <!-- Transactions -->
      <section v-else class="card chain-card mt-16">
        <div v-if="transactions.length" class="table-wrap">
          <table class="data-table">
            <thead><tr><th>类型</th><th>说明</th><th>钱包</th><th>状态</th><th>区块</th><th>交易哈希</th><th>时间</th></tr></thead>
            <tbody>
              <tr v-for="t in transactions" :key="t.id">
                <td><span class="badge tone-dark">{{ t.action }}</span></td>
                <td><strong>{{ t.title }}</strong><div v-if="t.detail" class="small muted">{{ t.detail }}</div></td>
                <td><AddressChip v-if="t.wallet" :address="t.wallet" compact /></td>
                <td><span class="badge badge-dot" :class="t.status === 'CONFIRMED' ? 'tone-success' : t.status === 'PENDING' ? 'tone-warning' : 'tone-danger'">{{ t.status }}</span></td>
                <td class="mono">{{ t.blockNumber ? "#" + t.blockNumber : "—" }}</td>
                <td><TxHash :hash="t.txHash" :link="!app.isDemo" /></td>
                <td class="small muted nowrap">{{ formatDateTimeShort(t.time) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <EmptyState v-else icon="history" title="还没有交易登记" description="发起任务交易后，登记记录会出现在这里。" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.sync-warning,
.sync-good {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 11px 14px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
}
.sync-warning {
  background: var(--warning-soft);
  color: var(--warning);
  border: 1px solid #FDE68A;
}
.sync-good {
  background: var(--success-soft);
  color: var(--success);
  border: 1px solid #C5E8D0;
}
.mode-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
}
.mode-dot.live {
  background: var(--success);
}
.chain-card {
  padding: 18px;
}
.chain-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 220px;
  height: 40px;
  padding: 0 11px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  color: var(--ink-3);
  background: var(--surface);
}
.search-box:focus-within {
  border-color: var(--ink);
  box-shadow: 0 0 0 3px rgba(132, 204, 22, 0.24);
}
.search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: var(--ink);
}
.filter-select {
  width: 180px;
  min-height: 40px;
}
.event-list {
  display: flex;
  flex-direction: column;
}
.event-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 4px;
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}
.event-row:last-child {
  border-bottom: 0;
}
.event-left {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 190px;
}
.event-mid {
  flex: 1;
  min-width: 200px;
}
.event-mid strong {
  font-size: 13px;
  font-weight: 500;
}
.event-sub {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 2px;
  font-size: 11px;
  color: var(--ink-3);
}
.event-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  min-width: 150px;
}
@media (max-width: 640px) {
  .chain-card {
    padding: 14px;
  }
  .filter-select {
    width: 100%;
  }
  .event-right {
    align-items: flex-start;
  }
}
</style>
