<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";

const props = withDefaults(
  defineProps<{ option: Record<string, unknown>; height?: number; ariaLabel?: string }>(),
  { height: 280, ariaLabel: "数据图表" }
);

const el = ref<HTMLDivElement | null>(null);
let chart: echarts.ECharts | null = null;
let ro: ResizeObserver | null = null;

function render() {
  if (!el.value) return;
  if (!chart) {
    chart = echarts.init(el.value, undefined, { renderer: "svg" });
  }
  chart.setOption(props.option as EChartsOption, { notMerge: true });
}

onMounted(() => {
  render();
  if (el.value && typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => chart?.resize());
    ro.observe(el.value);
  }
});

watch(
  () => props.option,
  () => render(),
  { deep: true }
);

onBeforeUnmount(() => {
  ro?.disconnect();
  chart?.dispose();
  chart = null;
});
</script>

<template>
  <div ref="el" class="data-chart" :style="{ height: height + 'px' }" role="img" :aria-label="ariaLabel" />
</template>

<style scoped>
.data-chart {
  width: 100%;
  min-width: 0;
}
</style>
