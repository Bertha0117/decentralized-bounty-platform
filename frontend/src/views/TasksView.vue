<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import CategoryBadge from "@/components/CategoryBadge.vue";
import EmptyState from "@/components/EmptyState.vue";
import PageHeader from "@/components/PageHeader.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TaskCard from "@/components/TaskCard.vue";
import UiPagination from "@/components/UiPagination.vue";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import type { Task } from "@/types";
import { formatTimeLeft, formatToken, shortAddress } from "@/utils/format";

const app = useAppStore();
const loading = ref(true);
const error = ref("");
const items = ref<Task[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 6;
const view = ref<"grid" | "list">("grid");
const advancedOpen = ref(false);

const filters = reactive({
  keyword: "",
  category: "",
  chainStatus: "",
  sort: "newest" as "newest" | "bounty" | "deadline" | "oldest",
  minBounty: "",
  maxBounty: "",
  publishedWithin: "" as "" | "1" | "7" | "30",
  deadlineFilter: "" as "" | "7d" | "24h" | "expired",
});

let debounceTimer: number | undefined;

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const res = await repository.getPublishedTasks({
      keyword: filters.keyword,
      category: filters.category,
      chainStatus: filters.chainStatus,
      sort: filters.sort,
      minBounty: filters.minBounty ? Number(filters.minBounty) : undefined,
      maxBounty: filters.maxBounty ? Number(filters.maxBounty) : undefined,
      publishedWithinDays: filters.publishedWithin ? Number(filters.publishedWithin) : undefined,
      deadlineFilter: filters.deadlineFilter,
      page: page.value,
      pageSize,
    });
    items.value = res.items;
    total.value = res.total;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载任务列表失败";
  } finally {
    loading.value = false;
  }
}

function scheduleLoad(resetPage = true) {
  if (resetPage) page.value = 1;
  if (debounceTimer) window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(load, 220);
}

function applyFilters() {
  page.value = 1;
  load();
}

function resetFilters() {
  filters.keyword = "";
  filters.category = "";
  filters.chainStatus = "";
  filters.sort = "newest";
  filters.minBounty = "";
  filters.maxBounty = "";
  filters.publishedWithin = "";
  filters.deadlineFilter = "";
  page.value = 1;
  load();
}

function setStatusQuick(status: string) {
  filters.chainStatus = filters.chainStatus === status ? "" : status;
}

function onPageChange(p: number) {
  page.value = p;
  load();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

watch(
  () => [filters.keyword, filters.category, filters.chainStatus, filters.sort, filters.publishedWithin, filters.deadlineFilter],
  () => scheduleLoad(true)
);
watch(() => app.mode, load);

onMounted(load);
onBeforeUnmount(() => {
  if (debounceTimer) window.clearTimeout(debounceTimer);
});

const activeAdvancedCount = computed(() => {
  let n = 0;
  if (filters.minBounty) n += 1;
  if (filters.maxBounty) n += 1;
  if (filters.publishedWithin) n += 1;
  if (filters.deadlineFilter) n += 1;
  return n;
});
const hasAnyFilter = computed(
  () =>
    Boolean(filters.keyword || filters.category || filters.chainStatus || filters.minBounty || filters.maxBounty || filters.publishedWithin || filters.deadlineFilter) ||
    filters.sort !== "newest"
);

const quickStatuses = [
  { value: "", label: "全部", icon: "grid" },
  { value: "Open", label: "待领取", icon: "circle-dot" },
  { value: "Claimed", label: "进行中", icon: "clock" },
  { value: "Submitted", label: "待审核", icon: "eye" },
  { value: "Completed", label: "已完成", icon: "check-circle" },
];
</script>

<template>
  <div class="container page">
    <PageHeader
      eyebrow="TASK MARKETPLACE"
      title="任务大厅"
      description="按类型、赏金、发布时间、状态与截止时间筛选赏金任务。所有任务状态都以链上合约和后端确认索引为准。"
    >
      <template #actions>
        <span class="chip">
          <span class="sync-dot" :class="{ live: app.mode === 'live' }" />
          {{ app.mode === "demo" ? "演示数据" : "已连接后端" }}
        </span>
        <span class="chip mono">#{{ app.sync.lastSyncedBlock }}</span>
        <RouterLink to="/publish" class="btn btn-primary">
          <AppIcon name="plus" :size="16" /> 发布任务
        </RouterLink>
      </template>
    </PageHeader>

    <section class="filter-card card">
      <div class="filter-main">
        <div class="search-box grow">
          <AppIcon name="search" :size="17" />
          <input v-model="filters.keyword" class="search-input" type="search" placeholder="搜索任务标题、描述或验收标准…" aria-label="搜索任务" />
        </div>
        <select v-model="filters.category" class="select filter-select" aria-label="按类型筛选">
          <option value="">全部类型</option>
          <option value="DEVELOPMENT">开发</option>
          <option value="DESIGN">设计</option>
          <option value="WRITING">写作</option>
          <option value="OTHER">其他</option>
        </select>
        <select v-model="filters.chainStatus" class="select filter-select" aria-label="按状态筛选">
          <option value="">全部状态</option>
          <option value="Open">待领取</option>
          <option value="Claimed">进行中</option>
          <option value="Submitted">待审核</option>
          <option value="Disputed">争议中</option>
          <option value="Completed">已完成</option>
          <option value="Resolved">已仲裁结算</option>
          <option value="Cancelled">已取消</option>
          <option value="Expired">已过期</option>
        </select>
        <select v-model="filters.sort" class="select filter-select" aria-label="排序方式">
          <option value="newest">最新发布</option>
          <option value="bounty">赏金最高</option>
          <option value="deadline">截止最早</option>
          <option value="oldest">最早发布</option>
        </select>
        <div class="view-toggle" role="group" aria-label="视图切换">
          <button type="button" class="view-btn" :class="{ active: view === 'grid' }" aria-label="卡片视图" title="卡片视图" @click="view = 'grid'">
            <AppIcon name="grid" :size="16" />
          </button>
          <button type="button" class="view-btn" :class="{ active: view === 'list' }" aria-label="列表视图" title="列表视图" @click="view = 'list'">
            <AppIcon name="list" :size="16" />
          </button>
        </div>
      </div>

      <div class="filter-sub">
        <div class="quick-row">
          <button
            v-for="s in quickStatuses"
            :key="s.value"
            type="button"
            class="quick-chip"
            :class="{ active: filters.chainStatus === s.value, all: s.value === '' }"
            @click="setStatusQuick(s.value)"
          >
            <AppIcon :name="s.icon" :size="13" /> {{ s.label }}
          </button>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" :aria-expanded="advancedOpen" @click="advancedOpen = !advancedOpen">
          <AppIcon name="sliders" :size="15" />
          高级筛选
          <span v-if="activeAdvancedCount" class="count-badge">{{ activeAdvancedCount }}</span>
          <AppIcon name="chevron-down" :size="14" :class="{ rotated: advancedOpen }" />
        </button>
      </div>

      <Transition name="fade">
        <div v-if="advancedOpen" class="advanced">
          <div class="field">
            <label class="label" for="min-bounty">最低赏金</label>
            <div class="input-group">
              <input id="min-bounty" v-model="filters.minBounty" class="input" type="number" min="0" placeholder="0" />
              <span class="input-suffix">mUSDC</span>
            </div>
          </div>
          <div class="field">
            <label class="label" for="max-bounty">最高赏金</label>
            <div class="input-group">
              <input id="max-bounty" v-model="filters.maxBounty" class="input" type="number" min="0" placeholder="不限" />
              <span class="input-suffix">mUSDC</span>
            </div>
          </div>
          <div class="field">
            <label class="label" for="published-range">发布时间</label>
            <select id="published-range" v-model="filters.publishedWithin" class="select">
              <option value="">全部时间</option>
              <option value="1">近 24 小时</option>
              <option value="7">近 7 天</option>
              <option value="30">近 30 天</option>
            </select>
          </div>
          <div class="field">
            <label class="label" for="deadline-range">截止时间</label>
            <select id="deadline-range" v-model="filters.deadlineFilter" class="select">
              <option value="">全部</option>
              <option value="7d">7 天内到期</option>
              <option value="24h">24 小时内到期</option>
              <option value="expired">已截止</option>
            </select>
          </div>
          <div class="advanced-actions">
            <button type="button" class="btn btn-primary btn-sm" @click="applyFilters"><AppIcon name="filter" :size="14" /> 应用筛选</button>
            <button type="button" class="btn btn-ghost btn-sm" @click="resetFilters"><AppIcon name="refresh" :size="14" /> 重置</button>
          </div>
        </div>
      </Transition>
    </section>

    <div class="result-bar between">
      <div class="result-count">
        <strong class="nums">{{ total }}</strong> 个任务
        <span v-if="hasAnyFilter" class="muted">· 已应用筛选</span>
      </div>
      <button v-if="hasAnyFilter" type="button" class="link-arrow small" @click="resetFilters">
        <AppIcon name="x" :size="14" /> 清空全部筛选
      </button>
    </div>

    <div v-if="loading" class="grid-3">
      <div v-for="i in 6" :key="i" class="card card-pad">
        <div class="skeleton" style="width: 42%; height: 22px" />
        <div class="skeleton mt-16" style="width: 88%; height: 22px" />
        <div class="skeleton mt-12" style="width: 100%; height: 40px" />
        <div class="skeleton mt-24" style="width: 52%; height: 30px" />
      </div>
    </div>

    <EmptyState v-else-if="error" icon="alert-circle" title="任务列表加载失败" :description="error">
      <button type="button" class="btn btn-primary btn-sm" @click="load">重试</button>
    </EmptyState>

    <EmptyState
      v-else-if="!items.length"
      icon="search"
      title="没有符合条件的任务"
      description="尝试放宽赏金范围、切换状态，或清空关键词后重新搜索。"
    >
      <button type="button" class="btn btn-primary btn-sm" @click="resetFilters">清空筛选</button>
    </EmptyState>

    <div v-else-if="view === 'grid'" class="grid-3">
      <TaskCard v-for="task in items" :key="task.id" :task="task" />
    </div>

    <div v-else class="list-view stack">
      <RouterLink v-for="task in items" :key="task.id" :to="'/tasks/' + task.id" class="task-row card">
        <div class="task-row-main">
          <div class="row row-wrap">
            <CategoryBadge :category="task.category" />
            <StatusBadge :status="task.chainStatus" />
            <span class="mono small muted">#{{ task.id }}</span>
          </div>
          <h3 class="task-row-title">{{ task.title }}</h3>
          <p class="task-row-desc">{{ task.description }}</p>
          <div class="task-row-meta">
            <span><AppIcon name="clock" :size="14" /> {{ formatTimeLeft(task.deadline) }}</span>
            <span><AppIcon name="user" :size="14" /> {{ shortAddress(task.publisher) }}</span>
          </div>
        </div>
        <div class="task-row-side">
          <span class="small muted">托管赏金</span>
          <strong class="task-row-reward nums">{{ formatToken(task.bountyAmount, 6, 0, true) }} <small>mUSDC</small></strong>
          <span class="btn btn-soft btn-sm">查看详情 <AppIcon name="arrow-right" :size="14" /></span>
        </div>
      </RouterLink>
    </div>

    <UiPagination :page="page" :page-size="pageSize" :total="total" @change="onPageChange" />
  </div>
</template>

<style scoped>
.filter-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  margin-bottom: 18px;
}
.filter-main {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.search-box {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 42px;
  padding: 0 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--ink-3);
  min-width: 240px;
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
  font-size: 14px;
  color: var(--ink);
}
.filter-select {
  width: 140px;
  min-height: 42px;
}
.view-toggle {
  display: inline-flex;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
  flex: none;
}
.view-btn {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
}
.view-btn.active {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--shadow-sm);
}
.filter-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.quick-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.quick-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink-3);
  font-size: 12px;
}
.quick-chip:hover {
  border-color: var(--ink);
  color: var(--ink);
}
.quick-chip.active {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
  font-weight: 500;
}
.count-badge {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--lime);
  color: var(--lime-ink);
  font-size: 10px;
  font-weight: 700;
}
.rotated {
  transform: rotate(180deg);
}
.advanced {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  align-items: end;
  padding: 14px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.advanced-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  grid-column: span 1;
}
.result-bar {
  margin-bottom: 16px;
  font-size: 13px;
  color: var(--ink-2);
}
.result-count strong {
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}
.sync-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
}
.sync-dot.live {
  background: var(--success);
}
.list-view {
  gap: 12px;
}
.task-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px;
  transition: border-color 0.18s ease, transform 0.18s var(--ease), box-shadow 0.18s ease;
}
.task-row:hover {
  border-color: var(--ink);
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}
.task-row-main {
  min-width: 0;
  flex: 1;
}
.task-row-title {
  margin-top: 8px;
  font-size: 17px;
  font-weight: 600;
}
.task-row-desc {
  margin-top: 5px;
  font-size: 13px;
  color: var(--ink-3);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.task-row-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 10px;
  font-size: 12px;
  color: var(--ink-3);
}
.task-row-meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.task-row-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  flex: none;
}
.task-row-reward {
  font-size: 22px;
  font-weight: 600;
  line-height: 1.2;
}
.task-row-reward small {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-3);
}
.task-row-side .btn {
  margin-top: 5px;
}
@media (max-width: 960px) {
  .advanced {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .advanced-actions {
    grid-column: 1 / -1;
  }
}
@media (max-width: 720px) {
  .filter-main {
    flex-direction: column;
    align-items: stretch;
  }
  .search-box {
    width: 100%;
  }
  .filter-select {
    width: 100%;
  }
  .view-toggle {
    align-self: flex-end;
  }
  .advanced {
    grid-template-columns: minmax(0, 1fr);
  }
  .task-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
  }
  .task-row-side {
    align-items: flex-start;
    width: 100%;
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
}
</style>
