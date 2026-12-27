import { api } from "@/api/client";
import { API_BASE_URL } from "@/config/network";
import type {
  ActivityPoint,
  ChainEvent,
  Proposal,
  ProposalState,
  SyncStatus,
  Task,
  VoteRecord,
} from "@/types";

export interface NetworkConfig {
  networkKey: string;
  chainId: string;
  networkName: string;
  deploymentBlock: number;
  confirmationsRequired: number;
  contracts: { name: string; address: string }[];
  tokens: { address: string; symbol: string; decimals: number }[];
}

export interface PageResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  sync?: SyncStatus;
}

export interface ChallengeResult {
  challengeId: string;
  message: string;
  expiresAt: string;
}

export interface LoginResult {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user?: { id?: number | string; nickname?: string; bio?: string };
}

export interface TaskQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  category?: string;
  chainStatus?: string;
  publisher?: string;
  worker?: string;
  scope?: "PUBLIC" | "MINE";
  recordStatus?: "DRAFT" | "PUBLISHED";
}

export interface TaskTransactionResult {
  id: string;
  taskId: string;
  action: string;
  txHash: string;
  status: string;
  blockNumber: number | null;
  confirmations: number;
  failureReason?: string | null;
  createdAt: string;
}

export interface AmmPoolResult {
  pairAddress: string;
  token0: string;
  token1: string;
  reserve0: string;
  reserve1: string;
  totalSupply: string;
  lpDecimals: number;
  asOfBlock: number;
}

export interface AmmQuoteResult {
  tokenIn: string;
  tokenOut: string;
  pairAddress: string;
  amountIn: string;
  amountOut: string;
  slippageBps: number;
  minimumAmountOut: string;
  asOfBlock: number;
}

export interface StakingSummaryResult {
  stakedBalance: string;
  earned: string;
  stakingDuration: number;
  availableRewards: string;
  totalStaked: string;
  aprBps: number;
  tokenAddress: string;
  decimals: number;
  asOfBlock: number;
}

export interface UserAssetsResult {
  walletAddress: string;
  nativeBalance: string;
  tokens: { address: string; symbol: string; decimals: number; balance: string }[];
  asOfBlock: number;
}

export interface StatisticsOverviewResult {
  taskCount: number;
  taskStatusCounts?: Record<string, number>;
  publishedTaskCount: number;
  claimedTaskCount: number;
  lockedBountyAmount: string;
  workerPaidAmount: string;
  publisherRefundAmount: string;
  swapCount: number;
  swapInputVolume?: { mUSDC?: string; BOUNTY?: string };
  proposalCount: number;
  sync?: SyncStatus;
}

// 基础配置
export const getHealth = (timeout = 2200) => api.get<{ status?: string }>("/health", undefined, timeout);
export const getConfigNetwork = (timeout = 2200) => api.get<NetworkConfig>("/config/network", undefined, timeout);
export const getSyncStatus = (timeout = 4000) => api.get<SyncStatus>("/chain/sync-status", undefined, timeout);

// 钱包认证与用户
export const authChallenge = (walletAddress: string, chainId: string) =>
  api.post<ChallengeResult>("/auth/challenge", { walletAddress, chainId });
export const authLogin = (challengeId: string, signature: string) =>
  api.post<LoginResult>("/auth/login", { challengeId, signature });
export const getProfile = () => api.get<{ id: number; walletAddress: string; nickname: string; avatarFileId?: string | null; bio: string; createdAt: string }>("/user/profile");
export const patchProfile = (payload: { nickname?: string; bio?: string; avatarFileId?: string | null }) =>
  api.patch("/user/profile", payload);

// 文件
export const uploadFile = (file: File) => {
  const form = new FormData();
  form.append("file", file);
  return api.upload<{ id: string; originalName: string; contentType: string; sizeBytes: number; sha256: string; createdAt: string }>("/files", form);
};
export const fileContentUrl = (fileId: string) => API_BASE_URL + "/files/" + fileId + "/content";
export const getFileContentBlob = (fileId: string) =>
  api.getBlob("/files/" + encodeURIComponent(fileId) + "/content");

// 任务
export const getTasks = (query: TaskQuery = {}) => api.get<PageResult<Task>>("/tasks", { ...query });
export const getTask = (taskId: number | string) => api.get<Task>("/tasks/" + taskId);
export const createTask = (payload: Record<string, unknown>) => api.post<Task>("/tasks", payload);
export const updateTask = (taskId: number | string, payload: Record<string, unknown>) => api.put<Task>("/tasks/" + taskId, payload);
export const createSubmission = (taskId: number | string, payload: { description: string; repositoryUrl?: string; fileIds?: string[] }) =>
  api.post<Record<string, unknown>>("/tasks/" + taskId + "/submissions", payload);
export const getSubmissions = (taskId: number | string) => api.get<Record<string, unknown>[]>("/tasks/" + taskId + "/submissions");
export const createDispute = (taskId: number | string, payload: { reason: string; fileIds?: string[] }) =>
  api.post<Record<string, unknown>>("/tasks/" + taskId + "/disputes", payload);
export const getDisputes = (taskId: number | string) => api.get<Record<string, unknown>[]>("/tasks/" + taskId + "/disputes");
export const registerTaskTransaction = (taskId: number | string, payload: { action: string; txHash: string; snapshotId?: string }) =>
  api.post<TaskTransactionResult>("/tasks/" + taskId + "/transactions", payload);
export const getTaskTransaction = (taskId: number | string, txHash: string) =>
  api.get<TaskTransactionResult>("/tasks/" + taskId + "/transactions/" + txHash);

// 链上数据与交易
export const getChainEvents = (query: Record<string, unknown> = {}) => api.get<PageResult<ChainEvent>>("/chain/events", query);
export const getChainTasks = (query: Record<string, unknown> = {}) => api.get<PageResult<Task>>("/chain/tasks", query);
export const getTransactions = (query: Record<string, unknown> = {}) => api.get<PageResult<Record<string, unknown>>>("/transactions", query);
export const getRegistrations = (query: Record<string, unknown> = {}) => api.get<PageResult<Record<string, unknown>>>("/transactions/registrations", query);

// AMM
export const getAmmPool = (pairAddress?: string) => api.get<AmmPoolResult>("/amm/pool", pairAddress ? { pairAddress } : undefined);
export const getAmmQuote = (params: { tokenIn: string; tokenOut: string; amountIn: string; slippageBps?: number }) =>
  api.get<AmmQuoteResult>("/amm/quote", params);
export const getAmmHistory = (query: Record<string, unknown> = {}) => api.get<PageResult<Record<string, unknown>>>("/amm/history", query);
export const getAmmPairs = () => api.get<string[]>("/amm/pairs");

// 质押与资产
export const getStakingSummary = () => api.get<StakingSummaryResult>("/staking/summary");
export const getStakingHistory = (query: Record<string, unknown> = {}) => api.get<PageResult<Record<string, unknown>>>("/staking/history", query);
export const getUserAssets = () => api.get<UserAssetsResult>("/user/assets");

// DAO
export const getDaoProposals = (query: Record<string, unknown> = {}) => api.get<PageResult<Proposal>>("/dao/proposals", query);
export const getDaoProposal = (id: number | string) => api.get<Proposal>("/dao/proposals/" + id);
export const getDaoProposalVotes = (id: number | string) =>
  api.get<PageResult<Record<string, unknown>>>("/dao/proposals/" + id + "/votes");
export const getDaoVotingPower = () => api.get<{ delegate: string; votes: string; proposalThreshold: string; meetsCurrentProposalThreshold: boolean; asOfBlock: number }>("/dao/voting-power");

// 统计
export const getStatsOverview = () => api.get<StatisticsOverviewResult>("/statistics/overview");
export const getStatsMe = () => api.get<Record<string, unknown>>("/statistics/me");
export const getStatsActivity = (params: { scope?: "PUBLIC" | "MINE"; days?: number } = {}) => api.get<{ timezone: string; days: number; items: ActivityPoint[]; sync?: SyncStatus }>("/statistics/activity", params);

export type { ProposalState };
