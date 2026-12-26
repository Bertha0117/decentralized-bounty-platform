<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";

withDefaults(
  defineProps<{
    label: string;
    value: string;
    unit?: string;
    hint?: string;
    icon?: string;
    tone?: "light" | "dark" | "lime";
    delta?: string;
    deltaTone?: "up" | "down" | "neutral";
  }>(),
  { tone: "light", unit: "", hint: "", icon: "", delta: "", deltaTone: "neutral" }
);
</script>

<template>
  <div class="stat-card" :class="'stat-' + tone">
    <div class="stat-top">
      <span class="stat-label">{{ label }}</span>
      <span v-if="icon" class="stat-icon"><AppIcon :name="icon" :size="17" /></span>
    </div>
    <div class="stat-value-row">
      <span class="stat-value nums">{{ value }}</span>
      <span v-if="unit" class="stat-unit">{{ unit }}</span>
    </div>
    <div class="stat-bottom">
      <span v-if="delta" class="stat-delta" :class="'delta-' + deltaTone">{{ delta }}</span>
      <span v-if="hint" class="stat-hint">{{ hint }}</span>
    </div>
  </div>
</template>

<style scoped>
.stat-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  min-width: 0;
}
.stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.stat-label {
  font-size: 12px;
  color: var(--ink-3);
  font-weight: 500;
}
.stat-icon {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--ink);
  flex: none;
}
.stat-value-row {
  display: flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
  flex-wrap: wrap;
}
.stat-value {
  font-size: 26px;
  font-weight: 600;
  line-height: 1.15;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.stat-unit {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-3);
}
.stat-bottom {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 18px;
}
.stat-hint {
  font-size: 12px;
  color: var(--ink-3);
}
.stat-delta {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
}
.delta-up {
  background: var(--lime-soft);
  color: var(--lime-ink);
}
.delta-down {
  background: var(--danger-soft);
  color: var(--danger);
}
.delta-neutral {
  background: var(--surface-3);
  color: var(--ink-2);
}
.stat-dark {
  background: var(--black-2);
  border-color: rgba(255, 255, 255, 0.08);
}
.stat-dark .stat-label,
.stat-dark .stat-unit,
.stat-dark .stat-hint {
  color: rgba(255, 255, 255, 0.56);
}
.stat-dark .stat-value {
  color: #fff;
}
.stat-dark .stat-icon {
  background: rgba(255, 255, 255, 0.08);
  color: var(--lime-bright);
}
.stat-lime {
  background: var(--lime-soft);
  border-color: #D7EFA7;
}
.stat-lime .stat-icon {
  background: rgba(132, 204, 22, 0.2);
  color: var(--lime-ink);
}
.stat-lime .stat-label,
.stat-lime .stat-unit,
.stat-lime .stat-hint {
  color: #40551A;
}
.stat-lime .stat-value {
  color: var(--lime-ink);
}
</style>
