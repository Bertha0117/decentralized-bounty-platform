<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import TxHash from "@/components/TxHash.vue";
import UiModal from "@/components/UiModal.vue";
import { useAppStore } from "@/stores/app";
import { useTxStore } from "@/stores/tx";

const tx = useTxStore();
const app = useAppStore();
const open = computed({
  get: () => tx.visible,
  set: (v: boolean) => {
    if (!v) tx.hide();
  },
});
const progress = computed(() => {
  if (!tx.steps.length) return 0;
  const done = tx.steps.filter((s) => s.status === "done").length;
  if (tx.status === "success") return 100;
  return Math.min(100, Math.round((done / tx.steps.length) * 100));
});
const doneSteps = computed(() => tx.steps.filter((s) => s.status === "done").length);
</script>

<template>
  <UiModal v-model="open" :size="md" :close-on-backdrop="false" :title="tx.title || '交易确认'" :subtitle="tx.subtitle">
    <div class="tx-modal">
      <div class="tx-status-hero" :class="'tx-' + tx.status">
        <span class="tx-status-icon">
          <AppIcon
            :name="tx.status === 'success' ? 'check' : tx.status === 'error' ? 'alert-triangle' : 'loader'"
            :size="26"
            :spin="tx.status === 'running'"
            :stroke-width="2.4"
          />
        </span>
        <div>
          <h3 class="tx-status-title">
            {{ tx.status === "success" ? "交易已确认" : tx.status === "error" ? "交易未完成" : "正在处理交易" }}
          </h3>
          <p class="tx-status-sub">
            {{ tx.status === "success" ? "已获得 " + tx.confirmations + " 个区块确认，状态已同步。" : tx.status === "error" ? tx.errorMessage : "请在钱包中确认交易，或等待区块确认，请勿关闭页面。" }}
          </p>
        </div>
      </div>

      <div class="tx-progress">
        <div class="between small muted">
          <span>执行进度</span>
          <span class="mono">{{ tx.status === "success" ? tx.steps.length : doneSteps }} / {{ tx.steps.length }}</span>
        </div>
        <div class="progress mt-8">
          <div class="progress-bar" :class="{ lime: tx.status === 'success' }" :style="{ width: progress + '%' }" />
        </div>
      </div>

      <ol class="tx-steps">
        <li v-for="(step, i) in tx.steps" :key="i" class="tx-step" :class="'step-' + step.status">
          <span class="step-dot">
            <AppIcon v-if="step.status === 'done'" name="check" :size="12" :stroke-width="3" />
            <AppIcon v-else-if="step.status === 'error'" name="x" :size="12" :stroke-width="3" />
            <AppIcon v-else-if="step.status === 'active'" name="loader" :size="12" :spin="true" />
          </span>
          <div class="step-text">
            <div class="step-label">{{ step.label }}</div>
            <div v-if="step.detail" class="step-detail">{{ step.detail }}</div>
          </div>
        </li>
      </ol>

      <div v-if="tx.status === 'success' && tx.txHash" class="tx-info-grid">
        <div>
          <span class="tx-info-label">交易哈希</span>
          <TxHash :hash="tx.txHash" :link="!app.isDemo" />
        </div>
        <div>
          <span class="tx-info-label">区块高度</span>
          <span class="mono tx-info-val">{{ tx.blockNumber ? "#" + tx.blockNumber : "—" }}</span>
        </div>
        <div>
          <span class="tx-info-label">区块确认</span>
          <span class="mono tx-info-val">{{ tx.confirmations }} / {{ tx.requiredConfirmations }}</span>
        </div>
      </div>

      <div v-if="tx.status === 'error'" class="tx-error-note" role="alert">
        <AppIcon name="info" :size="15" />
        <span>如果是钱包拒签，请重新发起并在 MetaMask 中确认；如果是链上回滚，请查看 failureReason 或区块浏览器。后端会把 PENDING / REORGED 视为未确认，前端不会显示成功。</span>
      </div>
    </div>

    <template #footer>
      <button v-if="tx.status === 'running'" type="button" class="btn btn-ghost" @click="tx.hide()">后台运行</button>
      <button type="button" class="btn btn-primary" @click="tx.hide()">
        {{ tx.status === "running" ? "隐藏" : "完成" }}
      </button>
    </template>
  </UiModal>
</template>

<style scoped>
.tx-modal {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.tx-status-hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border-radius: var(--radius);
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.tx-status-icon {
  display: inline-grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 12px;
  background: var(--ink);
  color: var(--lime-bright);
  flex: none;
}
.tx-success .tx-status-icon {
  background: var(--lime);
  color: var(--lime-ink);
}
.tx-error .tx-status-icon {
  background: var(--danger);
  color: #fff;
}
.tx-status-title {
  font-size: 16px;
  font-weight: 600;
}
.tx-status-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.5;
}
.tx-steps {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0;
}
.tx-step {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 8px 0;
}
.tx-step:not(:last-child)::before {
  content: "";
  position: absolute;
  left: 10px;
  top: 30px;
  bottom: -10px;
  width: 1px;
  background: var(--line);
}
.tx-step.step-done:not(:last-child)::before {
  background: var(--lime-strong);
}
.step-dot {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 21px;
  height: 21px;
  border-radius: 50%;
  border: 1.5px solid var(--line-strong);
  background: var(--surface);
  color: #fff;
  flex: none;
}
.step-done .step-dot {
  background: var(--lime-strong);
  border-color: var(--lime-strong);
  color: #fff;
}
.step-active .step-dot {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--lime-bright);
}
.step-error .step-dot {
  background: var(--danger);
  border-color: var(--danger);
}
.step-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-3);
}
.step-done .step-label,
.step-active .step-label {
  color: var(--ink);
}
.step-detail {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
}
.tx-info-grid {
  display: grid;
  grid-template-columns: 1.3fr 1fr 1fr;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface-2);
}
.tx-info-label {
  display: block;
  margin-bottom: 3px;
  font-size: 11px;
  color: var(--ink-3);
}
.tx-info-val {
  font-size: 12px;
  color: var(--ink);
}
.tx-error-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 7px;
  background: var(--danger-soft);
  color: #991B1B;
  font-size: 12px;
  line-height: 1.5;
}
@media (max-width: 560px) {
  .tx-info-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
