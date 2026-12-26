<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from "vue";
import AppIcon from "@/components/AppIcon.vue";

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    title?: string;
    subtitle?: string;
    size?: "sm" | "md" | "lg";
    closeOnBackdrop?: boolean;
  }>(),
  { size: "md", closeOnBackdrop: true }
);
const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();

function close() {
  emit("update:modelValue", false);
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && props.modelValue) close();
}

watch(
  () => props.modelValue,
  (open) => {
    if (typeof document !== "undefined") {
      document.body.style.overflow = open ? "hidden" : "";
    }
  }
);

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  if (typeof document !== "undefined") document.body.style.overflow = "";
});
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="modelValue" class="modal-backdrop" @click.self="closeOnBackdrop && close()">
        <div class="modal-panel" :class="'modal-' + size" role="dialog" aria-modal="true" :aria-label="title || '对话框'">
          <div class="modal-head">
            <div class="modal-title-wrap">
              <slot name="header">
                <h3 class="modal-title">{{ title }}</h3>
                <p v-if="subtitle" class="modal-sub">{{ subtitle }}</p>
              </slot>
            </div>
            <button type="button" class="modal-close" aria-label="关闭" @click="close">
              <AppIcon name="x" :size="18" />
            </button>
          </div>
          <div class="modal-body">
            <slot />
          </div>
          <div v-if="$slots.footer" class="modal-foot">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(11, 13, 18, 0.62);
  backdrop-filter: blur(4px);
  overflow-y: auto;
}
.modal-panel {
  width: 100%;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}
.modal-sm {
  max-width: 440px;
}
.modal-md {
  max-width: 580px;
}
.modal-lg {
  max-width: 780px;
}
.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 22px 14px;
  border-bottom: 1px solid var(--line);
}
.modal-title-wrap {
  min-width: 0;
}
.modal-title {
  font-size: 17px;
  font-weight: 600;
}
.modal-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--ink-3);
}
.modal-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex: none;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-3);
}
.modal-close:hover {
  background: var(--surface-2);
  color: var(--ink);
}
.modal-body {
  padding: 20px 22px;
  overflow-y: auto;
}
.modal-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 22px 18px;
  border-top: 1px solid var(--line);
  background: var(--surface-2);
}
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.2s ease;
}
.modal-enter-active .modal-panel,
.modal-leave-active .modal-panel {
  transition: transform 0.22s var(--ease), opacity 0.22s ease;
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .modal-panel,
.modal-leave-to .modal-panel {
  transform: translateY(14px) scale(0.98);
  opacity: 0;
}
@media (max-width: 560px) {
  .modal-backdrop {
    padding: 0;
    align-items: flex-end;
  }
  .modal-panel {
    max-height: 92vh;
    border-radius: 14px 14px 0 0;
  }
  .modal-head {
    padding: 16px 16px 12px;
  }
  .modal-body {
    padding: 16px;
  }
  .modal-foot {
    padding: 12px 16px 16px;
  }
}
</style>
