<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "@/components/AppIcon.vue";

const props = defineProps<{ page: number; pageSize: number; total: number }>();
const emit = defineEmits<{ (e: "change", page: number): void }>();
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const items = computed(() => {
  const total = pages.value;
  const cur = props.page;
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set<number>([1, total, cur - 1, cur, cur + 1]);
  const list = [...set].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  list.forEach((n, i) => {
    if (i > 0 && n - list[i - 1] > 1) out.push("…");
    out.push(n);
  });
  return out;
});
function go(p: number) {
  if (p < 1 || p > pages.value || p === props.page) return;
  emit("change", p);
}
</script>

<template>
  <div v-if="total > pageSize" class="pagination">
    <button type="button" class="page-btn" :disabled="page <= 1" aria-label="上一页" @click="go(page - 1)">
      <AppIcon name="arrow-left" :size="15" />
    </button>
    <template v-for="(item, idx) in items" :key="idx">
      <span v-if="item === '…'" class="page-ellipsis">…</span>
      <button v-else type="button" class="page-btn" :class="{ active: item === page }" @click="go(item as number)">{{ item }}</button>
    </template>
    <button type="button" class="page-btn" :disabled="page >= pages" aria-label="下一页" @click="go(page + 1)">
      <AppIcon name="arrow-right" :size="15" />
    </button>
  </div>
</template>

<style scoped>
.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 28px;
}
.page-btn {
  display: inline-grid;
  place-items: center;
  min-width: 34px;
  height: 34px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.page-btn:hover:not(:disabled) {
  border-color: var(--ink);
  color: var(--ink);
}
.page-btn:disabled {
  opacity: 0.4;
}
.page-btn.active {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
  font-weight: 600;
}
.page-ellipsis {
  color: var(--ink-4);
  padding: 0 2px;
}
</style>
