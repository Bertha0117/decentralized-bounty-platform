<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "@/components/AppIcon.vue";
import UiModal from "@/components/UiModal.vue";
import { DEMO_PERSONAS } from "@/data/seed";
import { useWalletStore } from "@/stores/wallet";

const wallet = useWalletStore();
const open = computed({
  get: () => wallet.modalOpen,
  set: (v: boolean) => {
    if (!v) wallet.cancelModal();
  },
});
const hasMetaMask = computed(() => typeof window !== "undefined" && Boolean(window.ethereum));

async function afterAuth() {
  // 路由守卫会在 requireAuth 的 Promise 完成后继续跳转；这里只清理重定向记录。
  wallet.redirect = null;
}

async function useMetaMask() {
  const ok = await wallet.connectMetaMask();
  if (ok) await afterAuth();
}

async function usePersona(key: string) {
  wallet.selectPersona(key);
  await afterAuth();
}

function reloadPage() {
  if (typeof window !== "undefined") window.location.reload();
}
</script>

<template>
  <UiModal v-model="open" size="lg" :close-on-backdrop="true">
    <template #header>
      <span class="eyebrow">CONNECT</span>
      <h3 class="modal-title">连接钱包</h3>
      <p class="modal-sub">使用 MetaMask 签名登录，或选择一个演示身份直接体验全部前端流程。</p>
    </template>

    <div class="wallet-modal">
      <section class="wallet-section">
        <div class="wallet-option">
          <div class="wallet-option-icon"><AppIcon name="wallet" :size="22" /></div>
          <div class="wallet-option-text">
            <h4>MetaMask 浏览器钱包</h4>
            <p>
              {{
                hasMetaMask
                  ? "已检测到钱包扩展。将切换到测试网络（Sepolia / 本地 Hardhat），签名登录并签发 JWT。"
                  : "未检测到 MetaMask。请在打开本页面的 Chrome / Edge 中安装并启用 MetaMask 后刷新；Codex 内置预览浏览器无法加载钱包扩展。仍可使用下方演示身份体验前端。"
              }}
            </p>
          </div>
          <button v-if="hasMetaMask" type="button" class="btn btn-primary" :disabled="wallet.connecting" @click="useMetaMask">
            <AppIcon :name="wallet.connecting ? 'loader' : 'wallet'" :size="16" :spin="wallet.connecting" />
            {{ wallet.connecting ? "正在连接…" : "连接 MetaMask" }}
          </button>
          <div v-else class="wallet-install">
            <a class="btn btn-primary" href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">
              <AppIcon name="external-link" :size="16" /> 安装 MetaMask
            </a>
            <button type="button" class="btn btn-ghost" @click="reloadPage">
              <AppIcon name="refresh" :size="15" /> 已安装，刷新页面
            </button>
          </div>
        </div>
        <div v-if="wallet.error" class="wallet-error" role="alert">
          <AppIcon name="alert-circle" :size="16" />
          <span>{{ wallet.error }}</span>
        </div>
      </section>

      <div class="wallet-divider"><span>或选择一个演示身份</span></div>

      <section class="persona-grid">
        <button
          v-for="p in DEMO_PERSONAS"
          :key="p.key"
          type="button"
          class="persona-card"
          :class="{ active: wallet.address === p.address }"
          @click="usePersona(p.key)"
        >
          <span class="persona-avatar" :style="{ background: p.tone }">{{ p.initials }}</span>
          <span class="persona-body">
            <span class="persona-head">
              <strong>{{ p.name }}</strong>
              <span class="badge tone-neutral">{{ p.role }}</span>
            </span>
            <span class="persona-tagline">{{ p.tagline }}</span>
            <span class="persona-address mono">{{ p.address.slice(0, 8) }}…{{ p.address.slice(-4) }}</span>
          </span>
          <AppIcon name="arrow-right" :size="16" class="persona-arrow" />
        </button>
      </section>

      <div class="wallet-note">
        <AppIcon name="info" :size="15" />
        <span>演示身份仅用于前端预览与验收测试，不发送到后端；选择后会切换到演示数据模式，状态保存在本地浏览器，24 小时后自动重置。</span>
      </div>
    </div>
  </UiModal>
</template>

<style scoped>
.wallet-modal {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.wallet-option {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface-2);
  flex-wrap: wrap;
}
.wallet-option-icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 10px;
  background: var(--ink);
  color: var(--lime-bright);
  flex: none;
}
.wallet-option-text {
  flex: 1;
  min-width: 180px;
}
.wallet-option-text h4 {
  font-size: 15px;
}
.wallet-option-text p {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.5;
}
.wallet-install {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.wallet-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 7px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12px;
}
.wallet-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--ink-3);
}
.wallet-divider::before,
.wallet-divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--line);
}
.persona-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.persona-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 13px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  text-align: left;
  transition: border-color 0.18s ease, transform 0.18s var(--ease), box-shadow 0.18s ease;
}
.persona-card:hover {
  border-color: var(--ink);
  transform: translateY(-1px);
  box-shadow: var(--shadow-md);
}
.persona-card.active {
  border-color: var(--lime-strong);
  background: var(--lime-soft);
}
.persona-avatar {
  display: inline-grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  flex: none;
}
.persona-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.persona-head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.persona-head strong {
  font-size: 14px;
  font-weight: 600;
}
.persona-head .badge {
  padding: 1px 7px;
  font-size: 11px;
}
.persona-tagline {
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.4;
}
.persona-address {
  font-size: 11px;
  color: var(--ink-4);
}
.persona-arrow {
  color: var(--ink-4);
  flex: none;
}
.persona-card:hover .persona-arrow {
  color: var(--ink);
}
.wallet-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 7px;
  background: var(--surface-2);
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.5;
}
.wallet-note .app-icon {
  color: var(--lime-strong);
  margin-top: 1px;
  flex: none;
}
@media (max-width: 560px) {
  .persona-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .wallet-option .btn {
    width: 100%;
  }
  .wallet-install {
    width: 100%;
  }
  .wallet-install .btn {
    flex: 1 1 160px;
  }
}
</style>
