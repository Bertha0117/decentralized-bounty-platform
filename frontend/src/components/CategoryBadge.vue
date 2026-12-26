<script setup lang="ts">
import { computed } from "vue";
import { CATEGORY_META } from "@/utils/task";
import type { TaskCategory } from "@/types";

const props = defineProps<{ category: TaskCategory }>();
const meta = computed(() => CATEGORY_META[props.category] || { label: props.category, tone: "neutral" });
</script>

<template>
  <span class="badge" :class="'tone-' + meta.tone">{{ meta.label }}</span>
</template>
