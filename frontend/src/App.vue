<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import AppFooter from "@/components/AppFooter.vue";
import AppHeader from "@/components/AppHeader.vue";
import ToastHost from "@/components/ToastHost.vue";
import TxProgressModal from "@/components/TxProgressModal.vue";
import WalletModal from "@/components/WalletModal.vue";
import { useAppStore } from "@/stores/app";
import { useWalletStore } from "@/stores/wallet";

const app = useAppStore();
const wallet = useWalletStore();
let timer: number | undefined;

function onUnauthorized() {
  wallet.logout();
}

onMounted(async () => {
  wallet.init();
  if (wallet.isDemoPersona) {
    app.enterDemo();
  } else {
    await app.bootstrap();
  }
  window.addEventListener("bounty-dao-unauthorized", onUnauthorized);
  timer = window.setInterval(() => {
    if (app.mode === "live") app.refreshSync();
  }, 15000);
});

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
  window.removeEventListener("bounty-dao-unauthorized", onUnauthorized);
});
</script>

<template>
  <div class="app-shell">
    <AppHeader />
    <main class="app-main">
      <RouterView v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>
    <AppFooter />
    <WalletModal />
    <TxProgressModal />
    <ToastHost />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}
.app-main {
  flex: 1;
  min-width: 0;
}
.page-enter-active,
.page-leave-active {
  transition: opacity 0.16s ease;
}
.page-enter-from,
.page-leave-to {
  opacity: 0;
}
</style>
