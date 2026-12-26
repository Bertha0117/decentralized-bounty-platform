<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import { DEMO_PERSONAS } from "@/data/seed";
import { useToastStore } from "@/stores/toast";
import { shortAddress } from "@/utils/format";

const props = withDefaults(
  defineProps<{ address: string | null | undefined; name?: string; compact?: boolean; showCopy?: boolean }>(),
  { compact: false, showCopy: true }
);
const toast = useToastStore();
const persona = computed(() => {
  if (!props.address) return null;
  return DEMO_PERSONAS.find((p) => p.address.toLowerCase() === props.address!.toLowerCase()) || null;
});
const label = computed(() => props.name || persona.value?.name || "");
const initial = computed(() => (label.value ? label.value.slice(0, 1) : "0"));
const tone = computed(() => persona.value?.tone || "#374151");

async function copy() {
  if (!props.address) return;
  try {
    await navigator.clipboard.writeText(props.address);
    toast.success("地址已复制", shortAddress(props.address, 6, 4));
  } catch {
    toast.info("完整地址", props.address);
  }
}
</script>

<template>
  <button
    v-if="address"
    type="button"
    class="address-chip"
    :class="{ compact }"
    :title="address"
    :aria-label="'复制地址 ' + address"
    @click.stop="copy"
  >
    <span class="address-avatar" :style="{ background: tone }">{{ initial }}</span>
    <span v-if="!compact" class="address-text">
      <span v-if="label" class="address-name">{{ label }}</span>
      <span class="address-hex mono">{{ shortAddress(address) }}</span>
    </span>
    <span v-else class="address-hex mono">{{ shortAddress(address) }}</span>
    <AppIcon v-if="showCopy && !compact" name="copy" :size="13" class="address-copy" />
  </button>
  <span v-else class="muted">—</span>
</template>

<style scoped>
.address-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 3px 8px 3px 4px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 12px;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.address-chip:hover {
  border-color: var(--ink);
  background: var(--surface-2);
}
.address-chip.compact {
  border: 0;
  background: transparent;
  padding: 0;
  gap: 0;
}
.address-avatar {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  flex: none;
}
.address-text {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}
.address-name {
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
}
.address-hex {
  color: var(--ink-3);
  font-size: 11px;
  white-space: nowrap;
}
.address-copy {
  color: var(--ink-4);
  flex: none;
}
</style>
