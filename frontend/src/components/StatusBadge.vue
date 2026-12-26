<script setup lang="ts">
import { computed } from "vue";
import { TASK_STATUS_META } from "@/utils/task";
import type { TaskStatus } from "@/types";

const props = withDefaults(defineProps<{ status: TaskStatus | null; dot?: boolean }>(), { dot: true });
const meta = computed(() =>
  props.status
    ? TASK_STATUS_META[props.status]
    : { label: "草稿", tone: "neutral", description: "尚未发布到链上" }
);
</script>

<template>
  <span class="badge" :class="['tone-' + meta.tone, { 'badge-dot': dot }]" :title="meta.description">{{ meta.label }}</span>
</template>
