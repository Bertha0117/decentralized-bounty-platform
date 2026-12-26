<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";

withDefaults(defineProps<{ icon?: string; title: string; description?: string }>(), { icon: "box", description: "" });
</script>

<template>
  <div class="empty-state">
    <span class="empty-icon"><AppIcon :name="icon" :size="24" /></span>
    <h3 class="empty-title">{{ title }}</h3>
    <p v-if="description" class="empty-desc">{{ description }}</p>
    <div v-if="$slots.default" class="empty-action"><slot /></div>
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 48px 20px;
  text-align: center;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  background: var(--surface-2);
}
.empty-icon {
  display: inline-grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--ink-2);
}
.empty-title {
  font-size: 15px;
  font-weight: 600;
}
.empty-desc {
  max-width: 420px;
  font-size: 13px;
  color: var(--ink-3);
}
.empty-action {
  margin-top: 6px;
}
</style>
