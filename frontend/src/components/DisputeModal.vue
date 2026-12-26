<script setup lang="ts">
import { ref, watch } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import FilePicker, { type PickedFile } from "@/components/FilePicker.vue";
import UiModal from "@/components/UiModal.vue";
import type { DisputeInput, Task } from "@/types";

const props = defineProps<{ modelValue: boolean; task: Task | null }>();
const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "submit", input: DisputeInput): void;
}>();

const reason = ref("");
const files = ref<PickedFile[]>([]);
const error = ref("");

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      reason.value = "";
      files.value = [];
      error.value = "";
    }
  }
);

function submit() {
  error.value = "";
  if (!reason.value.trim()) {
    error.value = "请填写争议原因";
    return;
  }
  if (reason.value.trim().length < 10) {
    error.value = "请把争议原因写清楚（至少 10 个字），方便 DAO 投票者判断";
    return;
  }
  emit("submit", {
    reason: reason.value.trim(),
    fileNames: files.value.map((f) => f.name),
    files: files.value.map((f) => f.file).filter((f): f is File => Boolean(f)),
  });
}
</script>

<template>
  <UiModal
    :model-value="modelValue"
    size="lg"
    title="发起争议"
    subtitle="赏金将被冻结，并进入 DAO 提案与投票仲裁流程"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="task" class="dispute-form">
      <div class="dispute-warning" role="alert">
        <AppIcon name="alert-triangle" :size="17" />
        <div>
          <strong>发起后赏金冻结，任何一方都不能单方面提取。</strong>
          <p>争议只能在成果提交后的 3 天审核期内发起，仅任务发布者或领取者可操作；证据快照保存后不可修改。</p>
        </div>
      </div>

      <div class="task-ref">
        <span class="badge tone-danger badge-dot">争议对象</span>
        <strong>任务 #{{ task.id }} · {{ task.title }}</strong>
      </div>

      <div class="field">
        <label class="label" for="dispute-reason">争议原因与依据 <span class="req">必填</span></label>
        <textarea
          id="dispute-reason"
          v-model="reason"
          class="textarea"
          maxlength="2000"
          placeholder="说明成果与验收标准的具体差异，以及你希望 DAO 如何分配赏金（例如：按 60% 支付给开发者）……"
        />
        <span class="hint">建议逐条对照验收标准，并说明你认为合理的赏金分配比例。</span>
      </div>

      <div class="field">
        <span class="label">证据附件</span>
        <FilePicker v-model="files" hint="可上传验收记录、对比截图、沟通说明等证据文件" />
      </div>

      <div class="hash-note">
        <AppIcon name="scale" :size="16" />
        <span>提交后调用 <code>BountyEscrow.openDispute(chainTaskId, evidenceHash)</code> 冻结赏金，并在 DAO 页面生成仲裁提案供 BOUNTY 持有者投票。</span>
      </div>

      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    </div>

    <template #footer>
      <button type="button" class="btn btn-ghost" @click="emit('update:modelValue', false)">取消</button>
      <button type="button" class="btn btn-danger-solid" @click="submit">
        <AppIcon name="scale" :size="15" /> 冻结赏金并发起争议
      </button>
    </template>
  </UiModal>
</template>

<style scoped>
.dispute-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.dispute-warning {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 13px 14px;
  border-radius: 8px;
  background: var(--danger-soft);
  border: 1px solid #F6C5C5;
  color: #991B1B;
}
.dispute-warning strong {
  font-size: 13px;
  font-weight: 600;
}
.dispute-warning p {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.5;
}
.dispute-warning .app-icon {
  margin-top: 2px;
  flex: none;
}
.task-ref {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 13px;
}
.task-ref strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.req {
  font-size: 11px;
  color: var(--danger);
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
.hash-note code {
  font-family: var(--font-mono);
  font-size: 11px;
  background: var(--surface-3);
  padding: 1px 4px;
  border-radius: 4px;
}
</style>
