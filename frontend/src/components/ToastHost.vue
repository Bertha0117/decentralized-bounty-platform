<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";
import { useToastStore } from "@/stores/toast";

const toast = useToastStore();
const iconMap: Record<string, string> = {
  success: "check-circle",
  error: "alert-circle",
  warning: "alert-triangle",
  info: "info",
};
</script>

<template>
  <Teleport to="body">
    <div class="toast-host" aria-live="polite">
      <TransitionGroup name="toast">
        <div v-for="t in toast.items" :key="t.id" class="toast-item" :class="'toast-' + t.type" role="status">
          <span class="toast-icon"><AppIcon :name="iconMap[t.type] || 'info'" :size="18" /></span>
          <div class="toast-body">
            <div class="toast-title">{{ t.title }}</div>
            <div v-if="t.message" class="toast-message">{{ t.message }}</div>
          </div>
          <button type="button" class="toast-close" aria-label="关闭通知" @click="toast.dismiss(t.id)">
            <AppIcon name="x" :size="14" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-host {
  position: fixed;
  top: 76px;
  right: 18px;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(360px, calc(100vw - 32px));
  pointer-events: none;
}
.toast-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 12px 12px 14px;
  background: var(--black-2);
  color: #F8FAFC;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  box-shadow: 0 16px 40px rgba(11, 13, 18, 0.28);
  pointer-events: auto;
}
.toast-icon {
  display: inline-flex;
  margin-top: 1px;
  color: #9CA3AF;
}
.toast-success .toast-icon {
  color: var(--lime-bright);
}
.toast-error .toast-icon {
  color: #F87171;
}
.toast-warning .toast-icon {
  color: #FBBF24;
}
.toast-info .toast-icon {
  color: #7DD3FC;
}
.toast-body {
  flex: 1;
  min-width: 0;
}
.toast-title {
  font-size: 13px;
  font-weight: 600;
}
.toast-message {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.64);
  overflow-wrap: anywhere;
}
.toast-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex: none;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.5);
}
.toast-close:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.22s ease, transform 0.22s var(--ease);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(16px);
}
</style>
