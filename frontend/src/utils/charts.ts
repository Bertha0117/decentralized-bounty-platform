import type { ActivityPoint } from "@/types";
import { formatToken, toNumber, compactNumber } from "@/utils/format";

const INK = "#111827";
const LIME = "#84CC16";
const LIME_DARK = "#65A30D";
const GRAY = "#9CA3AF";
const LINE = "#E7E7E1";
const MUTED = "#6B7280";

const tooltipStyle = {
  backgroundColor: "#111827",
  borderWidth: 0,
  padding: [10, 12],
  textStyle: { color: "#F9FAFB", fontSize: 12 },
  extraCssText: "border-radius:8px;box-shadow:0 12px 30px rgba(0,0,0,.22);",
};

function baseAxis(values: string[]) {
  return {
    xAxis: {
      type: "category",
      data: values,
      boundaryGap: false,
      axisLine: { lineStyle: { color: LINE } },
      axisTick: { show: false },
      axisLabel: { color: MUTED, fontSize: 11, margin: 12 },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitLine: { lineStyle: { color: LINE, type: "dashed" } },
      axisLabel: { color: MUTED, fontSize: 11 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
  };
}

export function lineChartOption(
  labels: string[],
  series: { name: string; data: number[]; color?: string; area?: boolean }[],
  unit = ""
) {
  const axis = baseAxis(labels);
  return {
    grid: { left: 8, right: 14, top: 36, bottom: 6, containLabel: true },
    tooltip: { trigger: "axis", ...tooltipStyle },
    legend: {
      top: 0,
      left: 0,
      icon: "roundRect",
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 16,
      textStyle: { color: MUTED, fontSize: 12 },
    },
    ...axis,
    xAxis: { ...axis.xAxis, boundaryGap: series.some((s) => s.area) ? false : false },
    series: series.map((s) => ({
      name: s.name,
      type: "line",
      smooth: true,
      symbol: "circle",
      symbolSize: 6,
      showSymbol: labels.length <= 10,
      data: s.data,
      lineStyle: { width: 2.5, color: s.color || INK },
      itemStyle: { color: s.color || INK, borderColor: "#fff", borderWidth: 2 },
      areaStyle: s.area
        ? {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: (s.color || LIME) + "44" },
                { offset: 1, color: (s.color || LIME) + "00" },
              ],
            },
          }
        : undefined,
      tooltip: { valueFormatter: (v: number) => compactNumber(Number(v)) + (unit ? " " + unit : "") },
    })),
  };
}

export function barChartOption(
  labels: string[],
  series: { name: string; data: number[]; color?: string; stack?: string }[],
  unit = ""
) {
  const axis = baseAxis(labels);
  return {
    grid: { left: 8, right: 14, top: 36, bottom: 6, containLabel: true },
    tooltip: { trigger: "axis", ...tooltipStyle },
    legend: {
      top: 0,
      left: 0,
      icon: "roundRect",
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 16,
      textStyle: { color: MUTED, fontSize: 12 },
    },
    xAxis: { ...axis.xAxis, boundaryGap: true },
    yAxis: axis.yAxis,
    series: series.map((s) => ({
      name: s.name,
      type: "bar",
      data: s.data,
      stack: s.stack,
      barMaxWidth: 26,
      itemStyle: { color: s.color || INK, borderRadius: s.stack ? [0, 0, 0, 0] : [4, 4, 0, 0] },
      tooltip: { valueFormatter: (v: number) => compactNumber(Number(v)) + (unit ? " " + unit : "") },
    })),
  };
}

export function donutChartOption(
  items: { name: string; value: number; color?: string }[],
  centerTitle?: string,
  centerSub?: string
) {
  const total = items.reduce((sum, it) => sum + it.value, 0);
  return {
    tooltip: { trigger: "item", ...tooltipStyle },
    legend: {
      bottom: 0,
      left: "center",
      icon: "circle",
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 14,
      textStyle: { color: MUTED, fontSize: 12 },
    },
    title:
      centerTitle !== undefined
        ? {
            text: centerTitle,
            subtext: centerSub,
            left: "center",
            top: "38%",
            textStyle: { color: INK, fontSize: 20, fontWeight: 600 },
            subtextStyle: { color: MUTED, fontSize: 11 },
          }
        : undefined,
    series: [
      {
        type: "pie",
        radius: ["58%", "78%"],
        center: ["50%", "46%"],
        avoidLabelOverlap: true,
        padAngle: 2,
        itemStyle: { borderRadius: 4, borderColor: "#fff", borderWidth: 2 },
        label: { show: false },
        emphasis: { scale: true, scaleSize: 4 },
        data: items.map((it, i) => ({
          name: it.name,
          value: it.value,
          itemStyle: {
            color: it.color || [INK, LIME, GRAY, LIME_DARK, "#374151", "#D1D5DB"][i % 6],
          },
        })),
        tooltip: {
          formatter: (p: { name: string; value: number; percent: number }) =>
            p.name + "：" + compactNumber(p.value) + "（" + p.percent.toFixed(1) + "%）",
        },
      },
    ],
    _total: total,
  };
}

export function activityChartOption(points: ActivityPoint[]) {
  const labels = points.map((p) => p.date.slice(5));
  return barChartOption(
    labels,
    [
      { name: "新建任务", data: points.map((p) => p.createdTasks), color: INK },
      { name: "完成任务", data: points.map((p) => p.completedTasks), color: LIME },
      { name: "代币兑换", data: points.map((p) => p.swapCount), color: "#C7C9C4" },
    ],
    "次"
  );
}

export function bountyPaidSeries(points: ActivityPoint[]): number[] {
  return points.map((p) => toNumber(p.workerPaidAmount, 6));
}

export function amountLabel(value: string, decimals: number): string {
  return formatToken(value, decimals, 2);
}
