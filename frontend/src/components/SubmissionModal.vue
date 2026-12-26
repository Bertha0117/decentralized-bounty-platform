<script setup lang="ts">
import { ref, watch } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import FilePicker, { type PickedFile } from "@/components/FilePicker.vue";
import UiModal from "@/components/UiModal.vue";
import type { SubmissionInput, Task } from "@/types";

const props = defineProps<{ modelValue: boolean; task: Task | null }>();
const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "submit", input: SubmissionInput): void;
}>();

const description = ref("");
const repositoryUrl = ref("");
const files = ref<PickedFile[]>([]);
const error = ref("");

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      description.value = "";
      repositoryUrl.value = "";
      files.value = [];
      error.value = "";
    }
  }
);

function submit() {
  error.value = "";
  if (!description.value.trim()) {
    error.value = "请填写成果说明";
    return;
  }
  if (description.value.trim().length < 10) {
    error.value = "成果说明至少写 10 个字，方便发布者验收";
    return;
  }
  if (repositoryUrl.value.trim() && !/^https?:\/\/.+/i.test(repositoryUrl.value.trim())) {
    error.value = "仓库链接需要以 http:// 或 https:// 开头";
    return;
  }
  emit("submit", {
    description: description.value.trim(),
    repositoryUrl: repositoryUrl.value.trim() || undefined,
    fileNames: files.value.map((f) => f.name),
    files: files.value.map((f) => f.file).filter((f): f is File => Boolean(f)),
  });
}
</script>

<template>
  <UiModal
    :model-value="modelValue"
    size="lg"
    title="提交成果"
    subtitle="保存不可变成果快照，并把 resultHash 原样传入 submitWork 上链"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="task" class="submission-form">
      <div class="task-ref">
        <span class="badge tone-dark">任务 #{{ task.id }}</span>
        <strong>{{ task.title }}</strong>
      </div>

      <div class="field">
        <label class="label" for="sub-desc">成果说明 <span class="req">必填</span></label>
        <textarea
          id="sub-desc"
          v-model="description"
          class="textarea"
          maxlength="2000"
          placeholder="说明你完成了哪些内容、如何运行、对应验收标准中的哪些条目……"
        />
        <span class="hint">保存后快照不可修改；如需调整可重新提交新快照，链上以最新摘要匹配的一份为准。</span>
      </div>

      <div class="field">
        <label class="label" for="sub-repo">仓库或演示链接 <span class="hint">可选</span></label>
        <div class="input-group">
          <input id="sub-repo" v-model="repositoryUrl" class="input" type="url" placeholder="https://github.com/example/demo" />
          <span class="input-suffix"><AppIcon name="github" :size="15" /></span>
        </div>
      </div>

      <div class="field">
        <span class="label">成果附件</span>
        <FilePicker v-model="files" hint="提交源码压缩包、说明文档或演示截图；后端最多保存 10 个附件" />
      </div>

      <div class="hash-note">
        <AppIcon name="shield-check" :size="16" />
        <span>点击提交后，后端会生成规范 JSON 与 SHA-256 摘要（resultHash），再由钱包调用 <code>submitWork(chainTaskId, resultHash)</code>。</span>
      </div>

      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    </div>

    <template #footer>
      <button type="button" class="btn btn-ghost" @click="emit('update:modelValue', false)">取消</button>
      <button type="button" class="btn btn-accent" @click="submit">
        <AppIcon name="send" :size="15" /> 保存快照并提交上链
      </button>
    </template>
  </UiModal>
</template>

<style scoped>
.submission-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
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
  background: var(--lime-soft);
  border: 1px solid #D7EFA7;
  color: var(--lime-ink);
  font-size: 12px;
  line-height: 1.55;
}
.hash-note code {
  font-family: var(--font-mono);
  font-size: 11px;
  background: rgba(26, 46, 5, 0.08);
  padding: 1px 4px;
  border-radius: 4px;
}
</style>
