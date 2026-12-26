const env = (import.meta.env || {}) as ImportMetaEnv;

export const API_BASE_URL = env.VITE_API_BASE_URL || "http://localhost:8080/api";

export const SEPOLIA_CHAIN_ID = Number(env.VITE_CHAIN_ID || 11155111);
export const SEPOLIA_CHAIN_ID_HEX = "0x" + SEPOLIA_CHAIN_ID.toString(16);
export const RPC_URL = env.VITE_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";

type ContractName =
  | "MockUSDC"
  | "BountyToken"
  | "BountyGovernor"
  | "BountyEscrow"
  | "AMMFactory"
  | "AMMPair"
  | "AMMRouter"
  | "Staking"
  | "WETH";

const DEFAULT_CONTRACTS: Record<ContractName, string> = {
  MockUSDC: env.VITE_MOCK_USDC_ADDRESS || "0x87C4dB2c9e34a7bc1b786d14202139c5A5B5d198",
  BountyToken: env.VITE_BOUNTY_TOKEN_ADDRESS || "0x1DF1321C20F26254ee48F2bBd82A542b7019A90C",
  BountyGovernor: env.VITE_BOUNTY_GOVERNOR_ADDRESS || "0xa8E29D268fC5573141ef3aFB337Dc5dFFB394f14",
  BountyEscrow: env.VITE_BOUNTY_ESCROW_ADDRESS || "0x82Db6a88ccC5AA61Bb8fC2C17954cd23b4226c7e",
  AMMFactory: env.VITE_AMM_FACTORY_ADDRESS || "0xBd971358e24ECEc15CfD3eA9DdBeE6665eec3c11",
  AMMPair: env.VITE_AMM_PAIR_ADDRESS || "0x501C7990a03DfB154fbb3681E6Aa41f68A82d6fC",
  AMMRouter: env.VITE_AMM_ROUTER_ADDRESS || "0xaD5Ac671EABA8Fbb1Cf3Aa434aBdB25B2f587a88",
  Staking: env.VITE_STAKING_ADDRESS || "0x208c5EFBc249Ca38Ed960Ac2eFe8Ea87cbA1912f",
  WETH: env.VITE_WETH_ADDRESS || "0x1389AccA95A3DcE39253ADAb8758054A95aEdFa0",
};

let runtimeContracts: Partial<Record<ContractName, string>> = {};

/** 实时模式下由 /config/network 下发的部署清单覆盖默认地址（支持 Sepolia / 本地 Hardhat） */
export function applyRuntimeContracts(list?: { name: string; address: string }[] | null) {
  runtimeContracts = {};
  if (!list) return;
  for (const item of list) {
    if (item && item.name && item.address) {
      runtimeContracts[item.name as ContractName] = item.address;
    }
  }
}

export const CONTRACTS = new Proxy(DEFAULT_CONTRACTS, {
  get(target, prop: string) {
    return runtimeContracts[prop as ContractName] || target[prop as ContractName];
  },
}) as Record<ContractName, string>;

export const DEPLOYMENT_BLOCK = 12410237;
export const CONFIRMATIONS_REQUIRED = 3;
export const SEPOLIA_CHAIN_NAME =
  env.VITE_CHAIN_NAME || (SEPOLIA_CHAIN_ID === 31337 ? "Hardhat Local" : "Sepolia");
export const ETHERSCAN_BASE = "https://sepolia.etherscan.io";

export const TOKEN_META = {
  mUSDC: {
    symbol: "mUSDC",
    name: "Mock USDC",
    address: CONTRACTS.MockUSDC,
    decimals: 6,
  },
  BOUNTY: {
    symbol: "BOUNTY",
    name: "Bounty Token",
    address: CONTRACTS.BountyToken,
    decimals: 18,
  },
  WETH: {
    symbol: "WETH",
    name: "Wrapped Ether",
    address: CONTRACTS.WETH,
    decimals: 18,
  },
  LP: {
    symbol: "LP",
    name: "BOUNTY / mUSDC LP",
    address: CONTRACTS.AMMPair,
    decimals: 18,
  },
} as const;

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
export const ZERO_HASH = "0x" + "0".repeat(64);

export const DEMO_NETWORK = {
  networkKey: "demo-sepolia",
  chainId: String(SEPOLIA_CHAIN_ID),
  networkName: SEPOLIA_CHAIN_NAME,
  deploymentBlock: DEPLOYMENT_BLOCK,
  confirmationsRequired: CONFIRMATIONS_REQUIRED,
  contracts: Object.entries(CONTRACTS).map(([name, address]) => ({ name, address })),
  tokens: [
    { address: CONTRACTS.MockUSDC, symbol: "mUSDC", decimals: 6 },
    { address: CONTRACTS.BountyToken, symbol: "BOUNTY", decimals: 18 },
    { address: CONTRACTS.WETH, symbol: "WETH", decimals: 18 },
  ],
};
