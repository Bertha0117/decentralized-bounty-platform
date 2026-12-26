/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_CHAIN_ID?: string;
  readonly VITE_CHAIN_NAME?: string;
  readonly VITE_RPC_URL?: string;
  readonly VITE_MOCK_USDC_ADDRESS?: string;
  readonly VITE_BOUNTY_TOKEN_ADDRESS?: string;
  readonly VITE_BOUNTY_GOVERNOR_ADDRESS?: string;
  readonly VITE_BOUNTY_ESCROW_ADDRESS?: string;
  readonly VITE_AMM_FACTORY_ADDRESS?: string;
  readonly VITE_AMM_PAIR_ADDRESS?: string;
  readonly VITE_AMM_ROUTER_ADDRESS?: string;
  readonly VITE_STAKING_ADDRESS?: string;
  readonly VITE_WETH_ADDRESS?: string;
  readonly VITE_DATA_MODE?: "auto" | "demo" | "live";
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  ethereum?: {
    isMetaMask?: boolean;
    request: (args: { method: string; params?: unknown[] | object }) => Promise<unknown>;
    on?: (event: string, handler: (...args: any[]) => void) => void;
    removeListener?: (event: string, handler: (...args: any[]) => void) => void;
  };
}

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, any>;
  export default component;
}
