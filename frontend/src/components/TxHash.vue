<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";
import { ETHERSCAN_BASE } from "@/config/network";
import { useToastStore } from "@/stores/toast";
import { shortHash } from "@/utils/format";

const props = withDefaults(defineProps<{ hash: string | null | undefined; link?: boolean; copy?: boolean }>(), {
  link: true,
  copy: true,
});
const toast = useToastStore();

async function copyHash() {
  if (!props.hash) return;
  try {
    await navigator.clipboard.writeText(props.hash);
    toast.success("交易哈希已复制", shortHash(props.hash, 6));
  } catch {
    toast.info("交易哈希", props.hash);
  }
}
</script>

<template>
  <span v-if="hash" class="tx-hash-wrap">
    <span class="mono tx-hash-text">{{ shortHash(hash) }}</span>
    <button v-if="copy" type="button" class="tx-icon-btn" aria-label="复制交易哈希" title="复制交易哈希" @click.stop="copyHash">
      <AppIcon name="copy" :size="12" />
    </button>
    <a
      v-if="link"
      class="tx-icon-btn"
      :href="ETHERSCAN_BASE + '/tx/' + hash"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="在 Etherscan 查看"
      title="在 Etherscan 查看"
      @click.stop
    >
      <AppIcon name="external-link" :size="12" />
    </a>
  </span>
  <span v-else class="muted">—</span>
</template>

<style scoped>
.tx-hash-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.tx-hash-text {
  font-size: 12px;
  color: var(--ink-2);
}
.tx-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-3);
}
.tx-icon-btn:hover {
  background: var(--surface-3);
  color: var(--ink);
}
</style>
