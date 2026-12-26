<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppIcon from "@/components/AppIcon.vue";
import { DEMO_PERSONAS } from "@/data/seed";
import { useAppStore } from "@/stores/app";
import { useDemoStore } from "@/stores/demo";
import { useToastStore } from "@/stores/toast";
import { useWalletStore } from "@/stores/wallet";
import { shortAddress } from "@/utils/format";

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const wallet = useWalletStore();
const demo = useDemoStore();
const toast = useToastStore();

const scrolled = ref(false);
const mobileOpen = ref(false);
const modeMenuOpen = ref(false);
const walletMenuOpen = ref(false);

const nav = [
  { label: "首页", to: "/", match: (p: string) => p === "/" },
  { label: "任务大厅", to: "/tasks", match: (p: string) => p === "/tasks" || (p.startsWith("/tasks/") && p !== "/tasks/new") },
  { label: "发布任务", to: "/publish", match: (p: string) => p === "/publish" },
  { label: "AMM", to: "/amm", match: (p: string) => p === "/amm" },
  { label: "质押", to: "/staking", match: (p: string) => p === "/staking" },
  { label: "DAO", to: "/dao", match: (p: string) => p === "/dao" },
  { label: "个人中心", to: "/me", match: (p: string) => p === "/me" },
];

function isActive(item: (typeof nav)[number]) {
  return item.match(route.path);
}

function onScroll() {
  scrolled.value = window.scrollY > 8;
}

function closeMenus() {
  modeMenuOpen.value = false;
  walletMenuOpen.value = false;
}

async function toggleDataMode() {
  modeMenuOpen.value = false;
  if (app.checking) return;
  if (app.mode === "demo") {
    const res = await app.toggleMode();
    if (res.ok && res.mode === "live") toast.success("已切换到实时后端", "正在读取后端接口与链上索引");
    else if (!res.ok) toast.warning("后端暂不可达", "已保持在演示模式，可稍后重试");
  } else {
    await app.setMode("demo");
    toast.info("已切换到演示模式", "使用本地演示数据");
  }
  closeMenus();
}

async function refreshSync() {
  modeMenuOpen.value = false;
  await app.refreshSync();
  toast.success("同步状态已刷新", "当前区块 #" + app.sync.lastSyncedBlock);
}

function resetDemo() {
  modeMenuOpen.value = false;
  demo.resetDemo();
  toast.success("演示数据已重置", "任务、余额、质押与 DAO 状态已恢复初始值");
}

function switchPersona(key: string) {
  wallet.selectPersona(key);
  walletMenuOpen.value = false;
  toast.info("已切换演示身份", wallet.displayName + " · " + wallet.roleLabel);
}

function logout() {
  wallet.logout();
  walletMenuOpen.value = false;
  toast.info("已断开连接", "本地会话已清除");
}

function connect() {
  wallet.openModal(route.fullPath);
}

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false;
    closeMenus();
  }
);

onMounted(() => {
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("click", closeMenus);
  onScroll();
});
onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
  document.removeEventListener("click", closeMenus);
});
</script>

<template>
  <header class="app-header" :class="{ scrolled }">
    <div class="header-inner">
      <RouterLink to="/" class="brand" aria-label="BountyDAO 首页">
        <span class="brand-mark"><span /></span>
        <span class="brand-name">BountyDAO</span>
        <span class="brand-chain mono">{{ app.network.chainId === "11155111" ? "SEPOLIA" : "CHAIN " + app.network.chainId }}</span>
      </RouterLink>

      <nav class="main-nav" aria-label="主导航">
        <RouterLink
          v-for="item in nav"
          :key="item.to"
          :to="item.to"
          class="nav-link"
          :class="{ active: isActive(item) }"
        >
          {{ item.label }}
        </RouterLink>
      </nav>

      <div class="header-right">
        <div class="menu-wrap" @click.stop>
          <button
            type="button"
            class="mode-pill"
            :class="{ live: app.mode === 'live', checking: app.checking }"
            :title="app.mode === 'demo' ? '当前使用本地演示数据，点击切换数据源' : '已连接 Spring Boot 后端，点击切换数据源'"
            @click="modeMenuOpen = !modeMenuOpen"
          >
            <span class="mode-dot" />
            <span class="mode-text">{{ app.modeLabel }}</span>
            <span class="mode-block mono">#{{ app.sync.lastSyncedBlock }}</span>
            <AppIcon name="chevron-down" :size="13" />
          </button>
          <Transition name="fade">
            <div v-if="modeMenuOpen" class="dropdown mode-menu">
              <div class="dropdown-head">
                <span class="dropdown-label">数据源</span>
                <span class="dropdown-value">{{ app.modeLabel }}</span>
              </div>
              <button type="button" class="dropdown-item" @click="toggleDataMode">
                <AppIcon name="refresh" :size="15" />
                <span>{{ app.mode === "demo" ? "切换到实时后端" : "切换到演示模式" }}</span>
              </button>
              <button type="button" class="dropdown-item" @click="refreshSync">
                <AppIcon name="activity" :size="15" />
                <span>刷新同步状态</span>
              </button>
              <button type="button" class="dropdown-item" @click="resetDemo">
                <AppIcon name="history" :size="15" />
                <span>重置演示数据</span>
              </button>
              <RouterLink to="/chain" class="dropdown-item" @click="modeMenuOpen = false">
                <AppIcon name="blocks" :size="15" />
                <span>查看链上数据</span>
              </RouterLink>
            </div>
          </Transition>
        </div>

        <div class="menu-wrap" @click.stop>
          <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-primary btn-sm connect-btn" @click="connect">
            <AppIcon name="wallet" :size="15" />
            <span>连接钱包</span>
          </button>
          <template v-else>
            <button type="button" class="wallet-btn" @click="walletMenuOpen = !walletMenuOpen">
              <span class="wallet-avatar" :style="{ background: wallet.persona?.tone || '#374151' }">
                {{ wallet.persona?.initials || "W" }}
              </span>
              <span class="wallet-meta">
                <span class="wallet-name">{{ wallet.displayName }}</span>
                <span class="wallet-addr mono">{{ shortAddress(wallet.address) }}</span>
              </span>
              <AppIcon name="chevron-down" :size="13" />
            </button>
            <Transition name="fade">
              <div v-if="walletMenuOpen" class="dropdown wallet-menu">
                <div class="dropdown-head">
                  <span class="dropdown-label">{{ wallet.roleLabel }}</span>
                  <span class="dropdown-value mono">{{ shortAddress(wallet.address, 6, 4) }}</span>
                </div>
                <RouterLink to="/me" class="dropdown-item" @click="walletMenuOpen = false">
                  <AppIcon name="user" :size="15" />
                  <span>个人中心</span>
                </RouterLink>
                <RouterLink to="/chain" class="dropdown-item" @click="walletMenuOpen = false">
                  <AppIcon name="blocks" :size="15" />
                  <span>链上数据</span>
                </RouterLink>
                <div class="dropdown-sep" />
                <div class="dropdown-caption">切换演示身份</div>
                <button
                  v-for="p in DEMO_PERSONAS"
                  :key="p.key"
                  type="button"
                  class="dropdown-item persona-item"
                  :class="{ current: wallet.address === p.address }"
                  @click="switchPersona(p.key)"
                >
                  <span class="mini-avatar" :style="{ background: p.tone }">{{ p.initials }}</span>
                  <span class="grow">{{ p.name }} · {{ p.role }}</span>
                  <AppIcon v-if="wallet.address === p.address" name="check" :size="14" />
                </button>
                <div class="dropdown-sep" />
                <button type="button" class="dropdown-item danger" @click="logout">
                  <AppIcon name="logout" :size="15" />
                  <span>退出连接</span>
                </button>
              </div>
            </Transition>
          </template>
        </div>

        <button type="button" class="btn btn-ghost btn-icon mobile-toggle" aria-label="打开导航菜单" @click.stop="mobileOpen = !mobileOpen">
          <AppIcon :name="mobileOpen ? 'x' : 'menu'" :size="19" />
        </button>
      </div>
    </div>

    <Transition name="mobile">
      <div v-if="mobileOpen" class="mobile-panel" @click.stop>
        <RouterLink
          v-for="item in nav"
          :key="item.to"
          :to="item.to"
          class="mobile-link"
          :class="{ active: isActive(item) }"
        >
          <span>{{ item.label }}</span>
          <AppIcon name="chevron-right" :size="16" />
        </RouterLink>
        <div class="mobile-meta">
          <span class="chip"><span class="mode-dot" :class="{ live: app.mode === 'live' }" />{{ app.modeLabel }}</span>
          <span class="chip mono">#{{ app.sync.lastSyncedBlock }}</span>
        </div>
        <button v-if="!wallet.isAuthenticated" type="button" class="btn btn-primary btn-block mt-12" @click="connect">
          <AppIcon name="wallet" :size="16" /> 连接钱包
        </button>
      </div>
    </Transition>
  </header>
</template>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 200;
  height: var(--header-h);
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--line);
  transition: box-shadow 0.2s ease;
}
.app-header.scrolled {
  box-shadow: 0 8px 26px rgba(17, 24, 39, 0.07);
}
.header-inner {
  display: flex;
  align-items: center;
  gap: 26px;
  width: 100%;
  max-width: var(--container);
  height: var(--header-h);
  margin: 0 auto;
  padding: 0 24px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  flex: none;
}
.brand-mark {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--ink);
}
.brand-mark span {
  width: 11px;
  height: 11px;
  background: var(--lime);
  transform: rotate(45deg);
  border-radius: 2px;
}
.brand-name {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.brand-chain {
  padding: 2px 6px;
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--ink-3);
}
.main-nav {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.nav-link {
  position: relative;
  padding: 8px 11px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-3);
  white-space: nowrap;
  transition: color 0.18s ease, background 0.18s ease;
}
.nav-link:hover {
  color: var(--ink);
  background: var(--surface-2);
}
.nav-link.active {
  color: var(--ink);
  font-weight: 600;
}
.nav-link.active::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: 1px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--lime-strong);
  transform: translateX(-50%);
}
.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.menu-wrap {
  position: relative;
}
.mode-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  font-size: 12px;
  color: var(--ink-2);
  white-space: nowrap;
}
.mode-pill:hover {
  border-color: var(--ink);
}
.mode-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
  box-shadow: 0 0 0 3px rgba(180, 83, 9, 0.12);
}
.mode-dot.live,
.mode-pill.live .mode-dot {
  background: var(--success);
  box-shadow: 0 0 0 3px rgba(21, 128, 61, 0.14);
}
.mode-block {
  color: var(--ink-3);
  font-size: 11px;
}
.mode-pill.checking .mode-dot {
  animation: pulse 1s infinite ease;
}
@keyframes pulse {
  50% {
    opacity: 0.35;
  }
}
.dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 300;
  min-width: 230px;
  padding: 6px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: 0 18px 46px rgba(17, 24, 39, 0.16);
}
.dropdown-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 9px 9px;
}
.dropdown-label {
  font-size: 11px;
  color: var(--ink-3);
}
.dropdown-value {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}
.dropdown-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-2);
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
}
.dropdown-item:hover {
  background: var(--surface-2);
  color: var(--ink);
}
.dropdown-item.danger {
  color: var(--danger);
}
.dropdown-item.current {
  background: var(--lime-soft);
  color: var(--lime-ink);
}
.dropdown-sep {
  height: 1px;
  margin: 5px 4px;
  background: var(--line);
}
.dropdown-caption {
  padding: 5px 9px 3px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-4);
}
.wallet-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 9px 0 5px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--surface);
}
.wallet-btn:hover {
  border-color: var(--ink);
}
.wallet-avatar {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
}
.wallet-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.15;
}
.wallet-name {
  font-size: 12px;
  font-weight: 600;
}
.wallet-addr {
  font-size: 9px;
  color: var(--ink-3);
}
.wallet-menu {
  min-width: 250px;
}
.mini-avatar {
  display: inline-grid;
  place-items: center;
  width: 21px;
  height: 21px;
  border-radius: 50%;
  color: #fff;
  font-size: 10px;
  font-weight: 600;
  flex: none;
}
.connect-btn {
  height: 36px;
  padding: 0 14px;
}
.mobile-toggle {
  display: none;
}
.mobile-panel {
  display: none;
}
@media (max-width: 1080px) {
  .mode-block {
    display: none;
  }
  .header-inner {
    gap: 14px;
  }
}
@media (max-width: 920px) {
  .main-nav {
    display: none;
  }
  .mobile-toggle {
    display: inline-flex;
  }
  .header-inner {
    justify-content: space-between;
  }
  .brand-chain {
    display: none;
  }
  .mobile-panel {
    display: flex;
    flex-direction: column;
    gap: 2px;
    position: absolute;
    top: var(--header-h);
    left: 0;
    right: 0;
    padding: 10px 16px 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    box-shadow: 0 18px 40px rgba(17, 24, 39, 0.14);
  }
  .mobile-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 11px 10px;
    border-radius: 7px;
    color: var(--ink-2);
    font-size: 14px;
  }
  .mobile-link:hover,
  .mobile-link.active {
    background: var(--surface-2);
    color: var(--ink);
  }
  .mobile-link.active {
    font-weight: 600;
  }
  .mobile-meta {
    display: flex;
    gap: 8px;
    padding: 8px 2px 2px;
    flex-wrap: wrap;
  }
}
@media (max-width: 640px) {
  .header-inner {
    padding: 0 16px;
  }
  .mode-text {
    display: none;
  }
  .mode-pill {
    padding: 0 8px;
  }
  .wallet-meta {
    display: none;
  }
  .wallet-btn {
    padding: 0 6px;
  }
  .connect-btn span {
    display: none;
  }
  .connect-btn {
    padding: 0 10px;
  }
}
.mobile-enter-active,
.mobile-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}
.mobile-enter-from,
.mobile-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
