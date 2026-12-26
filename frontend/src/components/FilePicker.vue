<script setup lang="ts">
import { ref } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import { uid } from "@/utils/format";

export interface PickedFile {
  id: string;
  name: string;
  size: number;
  file?: File;
}

const props = withDefaults(defineProps<{ modelValue: PickedFile[]; hint?: string; maxFiles?: number }>(), {
  hint: "支持 PNG / JPEG / PDF / TXT / ZIP，单文件不超过 10 MiB",
  maxFiles: 10,
});
const emit = defineEmits<{ (e: "update:modelValue", v: PickedFile[]): void }>();

const inputEl = ref<HTMLInputElement | null>(null);
const dragging = ref(false);

function humanSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1024 / 1024).toFixed(2) + " MB";
}

function addFiles(files: FileList | File[]) {
  const incoming = Array.from(files);
  const next = props.modelValue.slice();
  for (const file of incoming) {
    if (next.length >= props.maxFiles) break;
    next.push({ id: uid("pick"), name: file.name, size: file.size, file });
  }
  emit("update:modelValue", next);
}

function onInput(e: Event) {
  const input = e.target as HTMLInputElement;
  if (input.files?.length) addFiles(input.files);
  input.value = "";
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
}

function remove(id: string) {
  emit("update:modelValue", props.modelValue.filter((f) => f.id !== id));
}
</script>

<template>
  <div class="file-picker">
    <button
      type="button"
      class="dropzone"
      :class="{ dragging }"
      @click="inputEl?.click()"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <span class="dropzone-icon"><AppIcon name="upload" :size="20" /></span>
      <span class="dropzone-text">
        <strong>点击选择文件，或拖拽到此处</strong>
        <span>{{ hint }}</span>
      </span>
      <span class="dropzone-count">{{ modelValue.length }} / {{ maxFiles }}</span>
    </button>
    <input ref="inputEl" type="file" multiple class="hidden-input" @change="onInput" />
    <ul v-if="modelValue.length" class="file-list">
      <li v-for="f in modelValue" :key="f.id" class="file-row">
        <span class="file-icon"><AppIcon name="file" :size="15" /></span>
        <span class="file-name">{{ f.name }}</span>
        <span class="file-size mono">{{ humanSize(f.size) }}</span>
        <button type="button" class="file-remove" aria-label="移除文件" @click="remove(f.id)">
          <AppIcon name="x" :size="14" />
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.file-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dropzone {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 14px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  background: var(--surface-2);
  text-align: left;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.dropzone:hover,
.dropzone.dragging {
  border-color: var(--lime-strong);
  background: var(--lime-soft);
}
.dropzone-icon {
  display: inline-grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--ink);
  flex: none;
}
.dropzone-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.dropzone-text strong {
  font-size: 13px;
  font-weight: 500;
}
.dropzone-text span {
  font-size: 11px;
  color: var(--ink-3);
}
.dropzone-count {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-3);
  flex: none;
}
.hidden-input {
  display: none;
}
.file-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.file-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--surface);
  font-size: 12px;
}
.file-icon {
  color: var(--ink-3);
  flex: none;
}
.file-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.file-size {
  color: var(--ink-3);
  font-size: 11px;
  flex: none;
}
.file-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-3);
  flex: none;
}
.file-remove:hover {
  background: var(--danger-soft);
  color: var(--danger);
}
</style>
