import { BrowserProvider, Contract, JsonRpcProvider, type Signer } from "ethers";
import { CONTRACTS, RPC_URL, SEPOLIA_CHAIN_ID } from "@/config/network";
import AMMFactoryAbi from "@/contracts/abis/AMMFactory.json";
import AMMPairAbi from "@/contracts/abis/AMMPair.json";
import AMMRouterAbi from "@/contracts/abis/AMMRouter.json";
import BountyEscrowAbi from "@/contracts/abis/BountyEscrow.json";
import BountyGovernorAbi from "@/contracts/abis/BountyGovernor.json";
import BountyTokenAbi from "@/contracts/abis/BountyToken.json";
import MockUSDCAbi from "@/contracts/abis/MockUSDC.json";
import StakingAbi from "@/contracts/abis/Staking.json";
import WETHAbi from "@/contracts/abis/WETH.json";

export const ABIS = {
  AMMFactory: AMMFactoryAbi,
  AMMPair: AMMPairAbi,
  AMMRouter: AMMRouterAbi,
  BountyEscrow: BountyEscrowAbi,
  BountyGovernor: BountyGovernorAbi,
  BountyToken: BountyTokenAbi,
  MockUSDC: MockUSDCAbi,
  Staking: StakingAbi,
  WETH: WETHAbi,
} as const;

export async function getBrowserSigner(): Promise<Signer> {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new Error("未检测到 MetaMask 钱包扩展");
  }
  const provider = new BrowserProvider(window.ethereum as never);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== SEPOLIA_CHAIN_ID) {
    throw new Error("请将 MetaMask 切换到 Sepolia 测试网络（chainId 11155111）");
  }
  try {
    await provider.getBlockNumber();
  } catch {
    throw new Error(
      "MetaMask 当前配置的 Sepolia RPC 节点无法连接。请打开 MetaMask → 网络 → Sepolia → 编辑 RPC URL，改为 " +
        RPC_URL +
        " 后重试。"
    );
  }
  return provider.getSigner();
}

export function getReadProvider(): JsonRpcProvider {
  return new JsonRpcProvider(RPC_URL, SEPOLIA_CHAIN_ID);
}

export function getContracts(signer: Signer) {
  return {
    usdc: new Contract(CONTRACTS.MockUSDC, ABIS.MockUSDC, signer),
    bountyToken: new Contract(CONTRACTS.BountyToken, ABIS.BountyToken, signer),
    escrow: new Contract(CONTRACTS.BountyEscrow, ABIS.BountyEscrow, signer),
    router: new Contract(CONTRACTS.AMMRouter, ABIS.AMMRouter, signer),
    pair: new Contract(CONTRACTS.AMMPair, ABIS.AMMPair, signer),
    factory: new Contract(CONTRACTS.AMMFactory, ABIS.AMMFactory, signer),
    staking: new Contract(CONTRACTS.Staking, ABIS.Staking, signer),
    governor: new Contract(CONTRACTS.BountyGovernor, ABIS.BountyGovernor, signer),
    weth: new Contract(CONTRACTS.WETH, ABIS.WETH, signer),
  };
}

export function parseTaskCreated(receiptLogs: readonly unknown[], escrow: Contract): number | null {
  for (const log of receiptLogs) {
    try {
      const parsed = escrow.interface.parseLog(log as never);
      if (parsed?.name === "TaskCreated") {
        const taskId = parsed.args?.taskId ?? parsed.args?.[0];
        return taskId !== undefined ? Number(taskId) : null;
      }
    } catch {
      /* not this contract's log */
    }
  }
  return null;
}
