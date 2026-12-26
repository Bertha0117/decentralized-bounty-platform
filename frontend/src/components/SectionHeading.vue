<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";

withDefaults(defineProps<{ eyebrow?: string; title: string; description?: string; light?: boolean }>(), { light: false });
</script>

<template>
  <div class="section-heading" :class="{ light }">
    <div class="section-heading-text">
      <span v-if="eyebrow" class="eyebrow" :class="{ 'eyebrow-light': light }">{{ eyebrow }}</span>
      <h2 class="section-title">{{ title }}</h2>
      <p v-if="description" class="section-desc">{{ description }}</p>
    </div>
    <div v-if="$slots.action" class="section-heading-action">
      <slot name="action" />
    </div>
  </div>
</template>

<style scoped>
.section-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 24px;
  flex-wrap: wrap;
}
.section-heading-text {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 700px;
}
.section-desc {
  color: var(--ink-3);
  font-size: 14px;
}
.section-heading.light .section-title {
  color: #fff;
}
.section-heading.light .section-desc {
  color: rgba(255, 255, 255, 0.56);
}
@media (max-width: 640px) {
  .section-heading {
    margin-bottom: 18px;
  }
}
</style>
