<script setup lang="ts">
import { computed, ref, watch } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import UiModal from "@/components/UiModal.vue";
import type { ProposalInput, Task } from "@/types";

const props = defineProps<{ modelValue: boolean; disputedTasks: Task[]; presetTaskId?: number | null }>();
const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "submit", input: ProposalInput): void;
}>();

const kind = ref<"dispute" | "general">("dispute");
const taskId = ref<number | null>(null);
const workerBps = ref(6000);
const title = ref("");
const description = ref("");
const error = ref("");

const availableTasks = computed(() => props.disputedTasks.filter((t) => t.chainTaskId != null));
const selectedTask = computed(() => availableTasks.value.find((t) => t.chainTaskId === taskId.value) || null);
const workerPercent = computed(() => Math.round(workerBps.value / 100));
const publisherPercent = computed(() => 100 - workerPercent.value);

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      error.value = "";
      kind.value = availableTasks.value.length ? "dispute" : "general";
      taskId.value = props.presetTaskId ?? availableTasks.value[0]?.chainTaskId ?? null;
      workerBps.value = 6000;
      if (selectedTask.value) {
        title.value = "争议仲裁：" + selectedTask.value.title;
      } else {
        title.value = "";
      }
      description.value = "";
    }
  }
);

watch(taskId, (id) => {
  const task = availableTasks.value.find((t) => t.chainTaskId === id);
  if (task && kind.value === "dispute") {
    if (!title.value || title.value.startsWith("争议仲裁：")) {
      title.value = "争议仲裁：" + task.title;
    }
    if (!description.value) {
      description.value =
        "任务 #" + (task.chainTaskId ?? task.id) + " 的成果存在争议：" + (task.disputes[0]?.reason || "请补充争议事实与依据。") + " 请投票决定赏金分配比例。";
    }
  }
});

watch(kind, (k) => {
  if (k === "general") {
    title.value = "";
    description.value = "";
  } else if (selectedTask.value) {
    title.value = "争议仲裁：" + selectedTask.value.title;
  }
});

function submit() {
  error.value = "";
  if (!title.value.trim()) {
    error.value = "请填写提案标题";
    return;
  }
  if (!description.value.trim() || description.value.trim().length < 10) {
    error.value = "请把提案说明写清楚（至少 10 个字）";
    return;
  }
  if (kind.value === "dispute" && !taskId.value) {
    error.value = "请选择要仲裁的争议任务";
    return;
  }
  const input: ProposalInput = {
    kind: kind.value,
    title: title.value.trim(),
    description: description.value.trim(),
  };
  if (kind.value === "dispute" && taskId.value) {
    input.taskId = taskId.value;
    input.workerBps = workerBps.value;
  }
  emit("submit", input);
}
</script>

<template>
  <UiModal
    :model-value="modelValue"
    size="lg"
    title="发起 DAO 提案"
    subtitle="满足 100 BOUNTY 已委托票权门槛后，由钱包调用 BountyGovernor"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="proposal-form">
      <div class="segmented">
        <button type="button" class="segment" :class="{ active: kind === 'dispute' }" @click="kind = 'dispute'">
          <AppIcon name="scale" :size="15" /> 争议仲裁提案
        </button>
        <button type="button" class="segment" :class="{ active: kind === 'general' }" @click="kind = 'general'">
          <AppIcon name="landmark" :size="15" /> 社区治理提案
        </button>
      </div>

      <template v-if="kind === 'dispute'">
        <div v-if="!availableTasks.length" class="empty-inline">
          <AppIcon name="info" :size="16" />
          <span>当前没有处于“争议中”且缺少仲裁提案的任务。可先在任务详情页发起争议。</span>
        </div>
        <div v-else class="field">
          <label class="label" for="prop-task">选择争议任务</label>
          <select id="prop-task" v-model.number="taskId" class="select">
            <option v-for="t in availableTasks" :key="t.id" :value="t.chainTaskId">链上 #{{ t.chainTaskId }} · {{ t.title }}</option>
          </select>
        </div>

        <div v-if="selectedTask" class="split-box">
          <div class="split-head between">
            <span class="label">建议赏金分配</span>
            <span class="hint">对应 resolveDispute(chainTaskId, workerBps)</span>
          </div>
          <div class="split-values">
            <div class="split-side worker">
              <span class="split-label">开发者</span>
              <strong>{{ workerPercent }}%</strong>
              <span class="split-amount">{{ ((Number(selectedTask.bountyAmount) * workerBps) / 10000 / 1e6).toFixed(2) }} mUSDC</span>
            </div>
            <div class="split-side publisher">
              <span class="split-label">发布者退款</span>
              <strong>{{ publisherPercent }}%</strong>
              <span class="split-amount">{{ ((Number(selectedTask.bountyAmount) * (10000 - workerBps)) / 10000 / 1e6).toFixed(2) }} mUSDC</span>
            </div>
          </div>
          <input v-model.number="workerBps" type="range" min="0" max="10000" step="500" class="range" aria-label="开发者赏金比例" />
        </div>
      </template>

      <template v-else>
        <div class="empty-inline info">
          <AppIcon name="info" :size="16" />
          <span>通用提案会调用 <code>Governor.propose(targets, values, calldatas, description)</code>。演示模式会直接创建提案；真实模式需接入具体目标合约调用数据。</span>
        </div>
      </template>

      <div class="field">
        <label class="label" for="prop-title">提案标题</label>
        <input id="prop-title" v-model="title" class="input" maxlength="120" placeholder="用一句话说明提案要解决的问题" />
      </div>

      <div class="field">
        <label class="label" for="prop-desc">提案说明</label>
        <textarea
          id="prop-desc"
          v-model="description"
          class="textarea"
          maxlength="3000"
          placeholder="说明背景、事实依据、建议方案与预期结算结果……"
        />
      </div>

      <div class="hash-note">
        <AppIcon name="shield-check" :size="16" />
        <span>提交后提案进入投票阶段；时间与区块参数由前端模拟，真实环境由 Governor 合约的 votingDelay / votingPeriod 决定，后端会同步真实状态。</span>
      </div>

      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    </div>

    <template #footer>
      <button type="button" class="btn btn-ghost" @click="emit('update:modelValue', false)">取消</button>
      <button type="button" class="btn btn-accent" @click="submit">
        <AppIcon name="send" :size="15" /> 发起提案
      </button>
    </template>
  </UiModal>
</template>

<style scoped>
.proposal-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.segmented {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding: 4px;
  border-radius: 9px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.segment {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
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
.empty-inline {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 12px;
  color: var(--ink-2);
  line-height: 1.55;
}
.empty-inline.info {
  background: var(--info-soft);
  border-color: #BAE6FD;
  color: #075985;
}
.empty-inline code {
  font-family: var(--font-mono);
  font-size: 11px;
}
.split-box {
  padding: 13px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface-2);
}
.split-values {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 10px 0 12px;
}
.split-side {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 10px;
  border-radius: 7px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.split-label {
  font-size: 11px;
  color: var(--ink-3);
}
.split-side strong {
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.split-side.worker strong {
  color: var(--lime-strong);
}
.split-amount {
  font-size: 11px;
  color: var(--ink-3);
  font-family: var(--font-mono);
}
.range {
  width: 100%;
  accent-color: var(--lime-strong);
}
.hash-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1.55;
}
</style>
