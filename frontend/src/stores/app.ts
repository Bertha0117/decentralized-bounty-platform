import { defineStore } from "pinia";
import { getConfigNetwork, getSyncStatus } from "@/api";
import {
  applyRuntimeContracts,
  CONFIRMATIONS_REQUIRED,
  DEMO_NETWORK,
  DEPLOYMENT_BLOCK,
  SEPOLIA_CHAIN_ID,
} from "@/config/network";
import type { SyncStatus } from "@/types";

export type DataMode = "demo" | "live";

export interface NetworkConfig {
  networkKey: string;
  chainId: string;
  networkName: string;
  deploymentBlock: number;
  confirmationsRequired: number;
  contracts: { name: string; address: string }[];
  tokens: { address: string; symbol: string; decimals: number }[];
}

function demoNetwork(): NetworkConfig {
  return {
    networkKey: DEMO_NETWORK.networkKey,
    chainId: DEMO_NETWORK.chainId,
    networkName: DEMO_NETWORK.networkName,
    deploymentBlock: DEMO_NETWORK.deploymentBlock,
    confirmationsRequired: DEMO_NETWORK.confirmationsRequired,
    contracts: DEMO_NETWORK.contracts,
    tokens: DEMO_NETWORK.tokens,
  };
}

export function demoSyncStatus(): SyncStatus {
  const head = 12410895;
  return {
    enabled: true,
    deploymentBlock: DEPLOYMENT_BLOCK,
    nextBlock: head + 1,
    lastSyncedBlock: head,
    observedHead: head,
    confirmationsRequired: CONFIRMATIONS_REQUIRED,
    caughtUp: true,
    lastSuccessAt: new Date().toISOString(),
    lastError: null,
  };
}

function normalizeSync(raw: Partial<SyncStatus> | null | undefined): SyncStatus {
  const fallback = demoSyncStatus();
  if (!raw) return fallback;
  const toNum = (v: unknown, f: number): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : f;
  };
  return {
    enabled: raw.enabled ?? true,
    deploymentBlock: toNum(raw.deploymentBlock, fallback.deploymentBlock),
    nextBlock: toNum(raw.nextBlock, fallback.nextBlock),
    lastSyncedBlock: toNum(raw.lastSyncedBlock, fallback.lastSyncedBlock),
    observedHead: toNum(raw.observedHead, fallback.observedHead),
    confirmationsRequired: toNum(raw.confirmationsRequired, fallback.confirmationsRequired),
    caughtUp: raw.caughtUp ?? fallback.caughtUp,
    lastSuccessAt: raw.lastSuccessAt || fallback.lastSuccessAt,
    lastError: raw.lastError ?? null,
  };
}

function envMode(): "auto" | "demo" | "live" {
  const v = import.meta.env.VITE_DATA_MODE;
  return v === "demo" || v === "live" ? v : "auto";
}

export const useAppStore = defineStore("app", {
  state: () => ({
    mode: "demo" as DataMode,
    backendOnline: null as boolean | null,
    checking: false,
    network: demoNetwork(),
    sync: demoSyncStatus(),
    lastCheckedAt: 0,
    ready: false,
  }),
  getters: {
    isDemo: (state) => state.mode === "demo",
    chainId: (state) => Number(state.network.chainId || SEPOLIA_CHAIN_ID),
    modeLabel: (state) => (state.mode === "demo" ? "演示模式" : "实时后端"),
    blockHeight: (state) => state.sync.observedHead,
  },
  actions: {
    enterDemo() {
      applyRuntimeContracts(null);
      this.mode = "demo";
      this.backendOnline = false;
      this.network = demoNetwork();
      this.sync = demoSyncStatus();
      this.ready = true;
    },
    async bootstrap() {
      if (this.ready && !this.checking) {
        // still allow re-check on manual switch
      }
      const saved = typeof localStorage !== "undefined" ? localStorage.getItem("bounty-dao-data-mode") : null;
      const preferred = saved === "demo" || saved === "live" ? saved : envMode();
      if (preferred === "demo") {
        this.enterDemo();
        return;
      }
      this.checking = true;
      try {
        const net = await getConfigNetwork(2200);
        if (net && net.chainId) {
          this.network = {
            ...demoNetwork(),
            ...net,
            deploymentBlock: Number(net.deploymentBlock || DEPLOYMENT_BLOCK),
            confirmationsRequired: Number(net.confirmationsRequired || CONFIRMATIONS_REQUIRED),
            contracts: Array.isArray(net.contracts) && net.contracts.length ? net.contracts : demoNetwork().contracts,
            tokens: Array.isArray(net.tokens) && net.tokens.length ? net.tokens : demoNetwork().tokens,
          };
        }
        applyRuntimeContracts(this.network.contracts);
        const sync = await getSyncStatus(2200).catch(() => null);
        this.sync = normalizeSync(sync);
        this.backendOnline = true;
        this.mode = "live";
      } catch {
        this.enterDemo();
      } finally {
        this.checking = false;
        this.ready = true;
        this.lastCheckedAt = Date.now();
      }
    },
    async setMode(mode: DataMode) {
      try {
        if (typeof localStorage !== "undefined") localStorage.setItem("bounty-dao-data-mode", mode);
      } catch {
        /* ignore */
      }
      if (mode === "demo") {
        this.enterDemo();
        return true;
      }
      this.checking = true;
      try {
        const net = await getConfigNetwork(2500);
        this.network = {
          ...demoNetwork(),
          ...(net || {}),
          deploymentBlock: Number(net?.deploymentBlock || DEPLOYMENT_BLOCK),
          confirmationsRequired: Number(net?.confirmationsRequired || CONFIRMATIONS_REQUIRED),
          contracts: Array.isArray(net?.contracts) && net.contracts.length ? net.contracts : demoNetwork().contracts,
          tokens: Array.isArray(net?.tokens) && net.tokens.length ? net.tokens : demoNetwork().tokens,
        };
        applyRuntimeContracts(this.network.contracts);
        this.sync = normalizeSync(await getSyncStatus(2500).catch(() => null));
        this.mode = "live";
        this.backendOnline = true;
        return true;
      } catch {
        this.backendOnline = false;
        return false;
      } finally {
        this.checking = false;
        this.lastCheckedAt = Date.now();
        this.ready = true;
      }
    },
    async toggleMode() {
      if (this.mode === "demo") {
        const ok = await this.setMode("live");
        return { ok, mode: this.mode };
      }
      await this.setMode("demo");
      return { ok: true, mode: "demo" as DataMode };
    },
    async refreshSync() {
      if (this.mode === "demo") {
        this.sync.lastSuccessAt = new Date().toISOString();
        return;
      }
      try {
        const raw = await getSyncStatus(5000);
        this.sync = normalizeSync(raw);
        this.backendOnline = true;
        this.lastCheckedAt = Date.now();
      } catch {
        this.backendOnline = false;
      }
    },
  },
});
