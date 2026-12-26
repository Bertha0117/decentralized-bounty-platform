<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import type { Task, TaskStatus } from "@/types";
import { TASK_STATUS_META } from "@/utils/task";
import { formatTimeLeft } from "@/utils/format";

const props = defineProps<{ task: Task }>();

const steps = [
  { label: "待领取", statuses: ["Open"] as TaskStatus[] },
  { label: "已领取", statuses: ["Claimed"] as TaskStatus[] },
  { label: "成果待审", statuses: ["Submitted"] as TaskStatus[] },
  { label: "争议仲裁", statuses: ["Disputed"] as TaskStatus[] },
  { label: "已结算", statuses: ["Completed", "Resolved"] as TaskStatus[] },
];

const closed = computed(() => props.task.chainStatus === "Cancelled" || props.task.chainStatus === "Expired");
const currentIndex = computed(() => {
  const st = props.task.chainStatus;
  if (!st) return -1;
  if (st === "Cancelled" || st === "Expired") return -1;
  return steps.findIndex((s) => s.statuses.includes(st));
});
const terminal = computed(() => props.task.chainStatus === "Completed" || props.task.chainStatus === "Resolved");
const meta = computed(() =>
  props.task.chainStatus
    ? TASK_STATUS_META[props.task.chainStatus]
    : { label: "草稿", tone: "neutral", description: "尚未发布到链上" }
);

function stateOf(i: number): "done" | "current" | "pending" | "skipped" {
  if (closed.value) return i === 0 ? "done" : "pending";
  if (props.task.chainStatus === "Completed") {
    if (i <= 2) return "done";
    if (i === 3) return "skipped";
    return "done";
  }
  const cur = currentIndex.value;
  if (cur < 0) return "pending";
  if (terminal.value) return i <= cur ? "done" : "pending";
  if (i < cur) return "done";
  if (i === cur) return "current";
  return "pending";
}
</script>

<template>
  <div class="task-rail">
    <ol class="rail-list">
      <li v-for="(step, i) in steps" :key="step.label" class="rail-step" :class="'rail-' + stateOf(i)">
        <span class="rail-dot">
          <AppIcon v-if="stateOf(i) === 'done'" name="check" :size="11" :stroke-width="3" />
          <span v-else-if="stateOf(i) === 'current'" class="rail-core" />
        </span>
        <span class="rail-label">{{ step.label }}</span>
      </li>
    </ol>
    <div class="rail-note" :class="'tone-' + meta.tone">
      <div class="rail-note-head">
        <AppIcon :name="closed ? 'circle-x' : terminal ? 'check-circle' : 'info'" :size="15" />
        <strong>{{ meta.label }}</strong>
        <span v-if="task.chainStatus === 'Submitted' && task.reviewEndsAt" class="rail-countdown">
          {{ formatTimeLeft(task.reviewEndsAt) }}
        </span>
      </div>
      <p>{{ meta.description }}</p>
    </div>
  </div>
</template>

<style scoped>
.task-rail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.rail-list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0;
}
.rail-step {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  font-size: 13px;
  color: var(--ink-3);
}
.rail-step:not(:last-child)::before {
  content: "";
  position: absolute;
  left: 9px;
  top: 26px;
  bottom: -10px;
  width: 1px;
  background: var(--line);
}
.rail-done:not(:last-child)::before {
  background: var(--lime-strong);
}
.rail-dot {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  border: 1.5px solid var(--line-strong);
  background: var(--surface);
  color: #fff;
  flex: none;
}
.rail-done .rail-dot {
  background: var(--lime-strong);
  border-color: var(--lime-strong);
}
.rail-current .rail-dot {
  background: var(--ink);
  border-color: var(--ink);
}
.rail-core {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--lime-bright);
}
.rail-done .rail-label,
.rail-current .rail-label {
  color: var(--ink);
  font-weight: 500;
}
.rail-skipped .rail-dot {
  background: var(--surface-3);
  border-color: var(--line-strong);
}
.rail-skipped .rail-label {
  color: var(--ink-4);
}
.rail-current .rail-label {
  font-weight: 600;
}
.rail-note {
  padding: 11px 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 12px;
  color: var(--ink-2);
}
.rail-note-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 3px;
}
.rail-note-head strong {
  font-weight: 600;
}
.rail-note p {
  color: var(--ink-3);
  line-height: 1.55;
}
.rail-countdown {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-3);
}
.rail-note.tone-danger {
  background: var(--danger-soft);
  border-color: #F6C5C5;
  color: #991B1B;
}
.rail-note.tone-danger p {
  color: #991B1B;
}
.rail-note.tone-success {
  background: var(--success-soft);
  border-color: #C5E8D0;
  color: var(--success);
}
.rail-note.tone-success p {
  color: var(--success);
}
.rail-note.tone-lime {
  background: var(--lime-soft);
  border-color: #D7EFA7;
  color: var(--lime-ink);
}
.rail-note.tone-lime p {
  color: #40551A;
}
</style>
