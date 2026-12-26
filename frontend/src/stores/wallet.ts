import { defineStore } from "pinia";
import { BrowserProvider } from "ethers";
import { authChallenge, authLogin } from "@/api";
import {
  ETHERSCAN_BASE,
  RPC_URL,
  SEPOLIA_CHAIN_ID,
  SEPOLIA_CHAIN_ID_HEX,
  SEPOLIA_CHAIN_NAME,
} from "@/config/network";
import { DEMO_PERSONAS } from "@/data/seed";
import { useAppStore } from "@/stores/app";
import type { Persona } from "@/types";

let pendingResolver: ((ok: boolean) => void) | null = null;
let eventsBound = false;

export const useWalletStore = defineStore("wallet", {
  state: () => ({
    address: null as string | null,
    chainId: SEPOLIA_CHAIN_ID,
    accessToken: null as string | null,
    user: null as { id?: number | string; nickname?: string; bio?: string } | null,
    modalOpen: false,
    connecting: false,
    error: null as string | null,
    redirect: null as string | null,
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.address),
    persona(): Persona | null {
      if (!this.address) return null;
      return DEMO_PERSONAS.find((p) => p.address.toLowerCase() === this.address!.toLowerCase()) || null;
    },
    isDemoPersona(): boolean {
      return Boolean(this.persona);
    },
    displayName(): string {
      return this.persona?.name || this.user?.nickname || "已连接钱包";
    },
    roleLabel(): string {
      return this.persona?.role || "MetaMask 钱包";
    },
    fullAddress(): string {
      return this.address || "";
    },
  },
  actions: {
    init() {
      if (typeof localStorage === "undefined") return;
      const savedAddr = localStorage.getItem("bounty-dao-address");
      const token = localStorage.getItem("bounty-dao-token");
      if (savedAddr) {
        this.address = savedAddr;
        this.accessToken = token || (DEMO_PERSONAS.some((p) => p.address.toLowerCase() === savedAddr.toLowerCase()) ? "demo-token" : null);
      }
      this.bindWalletEvents();
    },
    bindWalletEvents() {
      if (eventsBound || typeof window === "undefined" || !window.ethereum?.on) return;
      eventsBound = true;
      window.ethereum.on("accountsChanged", (accounts: string[]) => {
        const next = Array.isArray(accounts) ? accounts[0] : null;
        if (this.isDemoPersona) return;
        if (!next) {
          this.logout();
        } else if (this.address && next.toLowerCase() !== this.address.toLowerCase()) {
          this.logout();
        }
      });
      window.ethereum.on("chainChanged", (hex: string) => {
        const n = Number.parseInt(hex, 16);
        if (Number.isFinite(n)) this.chainId = n;
      });
    },
    openModal(redirect?: string) {
      this.error = null;
      this.redirect = redirect || null;
      this.modalOpen = true;
    },
    requireAuth(redirect?: string): Promise<boolean> {
      if (this.isAuthenticated) return Promise.resolve(true);
      this.openModal(redirect);
      return new Promise<boolean>((resolve) => {
        pendingResolver = resolve;
      });
    },
    finishAuth() {
      this.modalOpen = false;
      this.connecting = false;
      this.error = null;
      if (pendingResolver) {
        const resolve = pendingResolver;
        pendingResolver = null;
        resolve(true);
      }
    },
    cancelModal() {
      this.modalOpen = false;
      this.connecting = false;
      this.error = null;
      if (pendingResolver) {
        const resolve = pendingResolver;
        pendingResolver = null;
        resolve(false);
      }
    },
    selectPersona(key: string) {
      const persona = DEMO_PERSONAS.find((p) => p.key === key);
      if (!persona) return;
      const app = useAppStore();
      app.enterDemo();
      this.address = persona.address;
      this.chainId = SEPOLIA_CHAIN_ID;
      this.accessToken = "demo-token";
      this.user = { id: key, nickname: persona.name };
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("bounty-dao-address", persona.address);
        localStorage.setItem("bounty-dao-token", "demo-token");
      }
      this.finishAuth();
    },
    async connectMetaMask(): Promise<boolean> {
      this.error = null;
      if (typeof window === "undefined" || !window.ethereum) {
        this.error = "未检测到 MetaMask，请先安装浏览器钱包扩展，或使用下方演示身份。";
        return false;
      }
      this.connecting = true;
      try {
        let accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as string[];
        if (!accounts?.[0]) throw new Error("钱包没有返回账户");
        let hex = (await window.ethereum.request({ method: "eth_chainId" })) as string;
        if (Number.parseInt(hex, 16) !== SEPOLIA_CHAIN_ID) {
          try {
            await window.ethereum.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: SEPOLIA_CHAIN_ID_HEX }],
            });
          } catch (switchErr) {
            const code = (switchErr as { code?: number })?.code;
            if (code === 4902) {
              await window.ethereum.request({
                method: "wallet_addEthereumChain",
                params: [
                  {
                    chainId: SEPOLIA_CHAIN_ID_HEX,
                    chainName: SEPOLIA_CHAIN_NAME,
                    rpcUrls: [RPC_URL],
                    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                    ...(SEPOLIA_CHAIN_ID === 11155111 ? { blockExplorerUrls: [ETHERSCAN_BASE] } : {}),
                  },
                ],
              });
            } else {
              throw switchErr;
            }
          }
          hex = (await window.ethereum.request({ method: "eth_chainId" })) as string;
        }
        if (Number.parseInt(hex, 16) !== SEPOLIA_CHAIN_ID) {
          throw new Error("请将 MetaMask 网络切换到 " + SEPOLIA_CHAIN_NAME + "（chainId " + SEPOLIA_CHAIN_ID + "）");
        }

        // 切换到新添加的本地链后，MetaMask 可能要求重新确认站点账户授权；
        // 不重新授权时 personal_sign 会返回 4100。
        accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as string[];
        const authorizedAddress = accounts?.[0];
        if (!authorizedAddress) throw new Error("钱包没有授权账户");

        const provider = new BrowserProvider(window.ethereum as never);
        const signer = await provider.getSigner(authorizedAddress);
        const signerAddress = await signer.getAddress();
        const challenge = await authChallenge(signerAddress, String(SEPOLIA_CHAIN_ID));
        const signature = await signer.signMessage(challenge.message);
        const login = await authLogin(challenge.challengeId, signature);
        this.address = signerAddress;
        this.chainId = SEPOLIA_CHAIN_ID;
        this.accessToken = login.accessToken;
        this.user = login.user || null;
        if (typeof localStorage !== "undefined") {
          localStorage.setItem("bounty-dao-address", signerAddress);
          localStorage.setItem("bounty-dao-token", login.accessToken);
        }
        await useAppStore().setMode("live");
        this.finishAuth();
        return true;
      } catch (e: unknown) {
        const err = e as { code?: number | string; message?: string };
        const message = err?.message || "";
        if (err?.code === 4001 || err?.code === "ACTION_REJECTED") {
          this.error = "已取消钱包授权或签名。";
        } else if (err?.code === 4100 || message.includes("4100") || message.includes("has not been authorized")) {
          this.error =
            "MetaMask 未授权当前账户/网络签名（4100）。请确认已选中要使用的账户并在 MetaMask 弹窗中允许连接与签名；若仍失败，可在 MetaMask → 已连接网站中删除 localhost:5173 后重试。";
        } else {
          this.error = err?.message || "连接 MetaMask 失败，请检查后端服务和网络设置。";
        }
        return false;
      } finally {
        this.connecting = false;
      }
    },
    logout() {
      this.address = null;
      this.accessToken = null;
      this.user = null;
      this.error = null;
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem("bounty-dao-address");
        localStorage.removeItem("bounty-dao-token");
      }
    },
  },
});
