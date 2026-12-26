<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import CategoryBadge from "@/components/CategoryBadge.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import type { Task } from "@/types";
import { formatDateTime, formatTimeLeft, formatToken, shortAddress } from "@/utils/format";

const props = defineProps<{ task: Task }>();
const reward = computed(() => formatToken(props.task.bountyAmount, 6, 0, true));
const now = Math.floor(Date.now() / 1000);
const expired = computed(() => props.task.deadline < now && (props.task.chainStatus === "Open" || props.task.chainStatus === "Claimed"));
const left = computed(() => formatTimeLeft(props.task.deadline));
</script>

<template>
  <RouterLink :to="'/tasks/' + task.id" class="task-card">
    <div class="task-top">
      <CategoryBadge :category="task.category" />
      <StatusBadge :status="task.chainStatus" />
    </div>
    <h3 class="task-title">{{ task.title }}</h3>
    <p class="task-desc">{{ task.description }}</p>
    <div class="task-meta">
      <span class="meta-item" :class="{ danger: expired }">
        <AppIcon name="clock" :size="14" />
        {{ expired ? "已截止 · 等待退款" : left }}
      </span>
      <span class="meta-item">
        <AppIcon name="user" :size="14" />
        {{ shortAddress(task.publisher) }}
      </span>
    </div>
    <div class="task-bottom">
      <div class="task-reward">
        <span class="reward-label">托管赏金</span>
        <span class="reward-value"><span class="nums">{{ reward }}</span> <small>mUSDC</small></span>
      </div>
      <div class="task-foot-right">
        <span class="task-date">{{ formatDateTime(task.createdAt).slice(5, 10) }}</span>
        <span class="task-arrow"><AppIcon name="arrow-up-right" :size="17" /></span>
      </div>
    </div>
  </RouterLink>
</template>

<style scoped>
.task-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  transition: transform 0.2s var(--ease), border-color 0.2s ease, box-shadow 0.2s ease;
  min-width: 0;
}
.task-card:hover {
  transform: translateY(-3px);
  border-color: var(--ink);
  box-shadow: var(--shadow-md);
}
.task-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.task-title {
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 46px;
}
.task-desc {
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.65;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 43px;
}
.task-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-3);
}
.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.meta-item.danger {
  color: var(--danger);
}
.task-bottom {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.task-reward {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.reward-label {
  font-size: 11px;
  color: var(--ink-3);
}
.reward-value {
  font-size: 21px;
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}
.reward-value small {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-3);
}
.task-foot-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.task-date {
  font-size: 11px;
  color: var(--ink-4);
  font-family: var(--font-mono);
}
.task-arrow {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--ink-2);
  transition: background 0.18s ease, color 0.18s ease;
}
.task-card:hover .task-arrow {
  background: var(--ink);
  color: var(--lime-bright);
}
</style>
