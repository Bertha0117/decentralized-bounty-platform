export type TaskStatus =
  | "Open"
  | "Claimed"
  | "Submitted"
  | "Disputed"
  | "Completed"
  | "Cancelled"
  | "Expired"
  | "Resolved";

export type TaskCategory = "DEVELOPMENT" | "DESIGN" | "WRITING" | "OTHER";

export type TxAction =
  | "CREATE"
  | "CLAIM"
  | "SUBMIT"
  | "APPROVE"
  | "CLAIM_AFTER_REVIEW"
  | "CANCEL"
  | "REFUND_EXPIRED"
  | "OPEN_DISPUTE";

export type TxStatus = "PENDING" | "CONFIRMED" | "FAILED" | "REORGED";

export type ProposalState =
  | "Pending"
  | "Active"
  | "Canceled"
  | "Defeated"
  | "Succeeded"
  | "Queued"
  | "Expired"
  | "Executed";

export type VoteSupport = "for" | "against" | "abstain";

export interface Persona {
  key: string;
  address: string;
  name: string;
  role: string;
  tagline: string;
  initials: string;
  tone: string;
}

export interface DemoFile {
  id: string;
  name: string;
  size: number;
}

export interface TaskEvent {
  id: string;
  event: string;
  title: string;
  detail: string;
  txHash: string;
  blockNumber: number;
  time: string;
  actor?: string;
}

export interface Submission {
  id: string;
  taskId: string;
  author: string;
  description: string;
  repositoryUrl?: string;
  fileNames: string[];
  resultHash: string;
  confirmationStatus: "OFFCHAIN_ONLY" | "CONFIRMED";
  txHash?: string;
  createdAt: string;
}

export interface Dispute {
  id: string;
  taskId: string;
  author: string;
  reason: string;
  fileNames: string[];
  evidenceHash: string;
  confirmationStatus: "OFFCHAIN_ONLY" | "CONFIRMED";
  txHash?: string;
  createdAt: string;
}

export interface Task {
  id: string;
  /** 后端 /chain/tasks 返回的链下任务 ID；没有链下记录时为 null */
  offchainTaskId?: string | null;
  chainTaskId: number | null;
  metadataId: string;
  title: string;
  description: string;
  category: TaskCategory;
  /** mUSDC 最小单位（6 位小数） */
  bountyAmount: string;
  /** Unix 秒 */
  deadline: number;
  acceptanceCriteria: string;
  attachmentIds: string[];
  attachmentFiles?: DemoFile[];
  publisher: string;
  worker: string | null;
  recordStatus: "DRAFT" | "PUBLISHED";
  chainStatus: TaskStatus | null;
  syncStatus: "UNSYNCED" | "PENDING" | "CONFIRMED" | "FAILED" | "REORGED";
  reviewEndsAt: number | null;
  version: number;
  lastSyncedBlock: number | null;
  createdAt: string;
  updatedAt: string;
  submissions: Submission[];
  disputes: Dispute[];
  events: TaskEvent[];
}

export interface TaskDraftInput {
  title: string;
  description: string;
  category: TaskCategory;
  bountyAmount: string;
  deadline: number;
  acceptanceCriteria: string;
  attachmentIds: string[];
  attachmentFiles: DemoFile[];
}

export interface SubmissionInput {
  description: string;
  repositoryUrl?: string;
  fileNames: string[];
  files?: File[];
}

export interface DisputeInput {
  reason: string;
  fileNames: string[];
  files?: File[];
}

export interface VoteRecord {
  voter: string;
  support: VoteSupport;
  /** BOUNTY 最小单位（18 位小数） */
  weight: string;
  txHash: string;
  time: string;
}

export interface Proposal {
  /** Governor 提案 ID（uint256 十进制字符串，避免大整数精度丢失） */
  id: string;
  title: string;
  description: string;
  proposer: string;
  state: ProposalState;
  createdAt: string;
  snapshotBlock: number;
  deadlineBlock: number;
  forVotes: string;
  againstVotes: string;
  abstainVotes: string;
  quorum: string;
  targets: string[];
  values: string[];
  calldatas: string[];
  descriptionHash: string;
  dispute: { taskId: number; workerBps: number } | null;
  votes: VoteRecord[];
}

export interface ProposalInput {
  kind: "dispute" | "general";
  title: string;
  description: string;
  /** BountyEscrow 中的链上任务 ID */
  taskId?: number;
  workerBps?: number;
}

export interface TokenMeta {
  symbol: string;
  name: string;
  address: string;
  decimals: number;
}

export interface DemoBalances {
  /** mUSDC 最小单位 */
  musdc: string;
  /** BOUNTY 最小单位 */
  bounty: string;
  /** LP 最小单位 */
  lp: string;
  /** ETH 最小单位（wei） */
  native: string;
  /** WETH 最小单位（18 位） */
  weth?: string;
}

export interface PoolState {
  reserveBounty: string;
  reserveMusdc: string;
  lpTotalSupply: string;
  volume24hMusdc: string;
  priceHistory: { t: number; price: number }[];
}

export interface SwapRecord {
  id: string;
  wallet: string;
  tokenIn: "mUSDC" | "BOUNTY";
  tokenOut: "mUSDC" | "BOUNTY";
  amountIn: string;
  amountOut: string;
  minOut: string;
  slippageBps: number;
  priceImpactBps: number;
  live?: boolean;
  txHash: string;
  time: string;
}

export interface LiquidityRecord {
  id: string;
  wallet: string;
  kind: "add" | "remove";
  amountMusdc: string;
  amountBounty: string;
  lpAmount: string;
  txHash: string;
  time: string;
}

export interface StakingPosition {
  /** BOUNTY 最小单位 */
  staked: string;
  earned: string;
  /** 秒 */
  duration: number;
}

export interface StakingPool {
  totalStaked: string;
  availableRewards: string;
  aprBps: number;
}

export interface StakingHistoryItem {
  id: string;
  wallet: string;
  kind: "stake" | "unstake" | "claim" | "fund";
  amount: string;
  txHash: string;
  time: string;
}

export interface TransactionRecord {
  id: string;
  wallet: string;
  action: TxAction | "APPROVE" | "SWAP" | "ADD_LIQUIDITY" | "REMOVE_LIQUIDITY" | "WRAP" | "UNWRAP" | "STAKE" | "UNSTAKE" | "CLAIM_REWARD" | "DELEGATE" | "VOTE" | "PROPOSE" | "EXECUTE";
  title: string;
  status: TxStatus;
  txHash: string;
  blockNumber: number | null;
  time: string;
  detail?: string;
}

export interface UserProfile {
  address: string;
  nickname: string;
  bio: string;
  avatarFileId?: string | null;
  avatarDataUrl?: string;
  joinedAt: string;
}

export interface ActivityPoint {
  date: string;
  createdTasks: number;
  completedTasks: number;
  swapCount: number;
  stakingOperations: number;
  proposalCount: number;
  voteCount: number;
  /** mUSDC 最小单位 */
  workerPaidAmount: string;
}

export interface ChainEvent {
  id: string;
  chainId: number;
  txHash: string;
  blockNumber: number;
  blockHash: string;
  blockTime: number;
  logIndex: number;
  contract: string;
  contractAddress: string;
  event: string;
  actor: string;
  recipient: string;
  chainTaskId: number | null;
  proposalId: string | null;
  data: Record<string, string | number | null>;
}

export interface SyncStatus {
  enabled: boolean;
  deploymentBlock: number;
  nextBlock: number;
  lastSyncedBlock: number;
  observedHead: number;
  confirmationsRequired: number;
  caughtUp: boolean;
  lastSuccessAt: string;
  lastError: string | null;
}

export interface PlatformStats {
  taskCount: number;
  publishedTaskCount: number;
  claimedTaskCount: number;
  lockedBountyAmount: string;
  workerPaidAmount: string;
  publisherRefundAmount: string;
  swapCount: number;
  swapInputVolume: { mUSDC: string; BOUNTY: string };
  proposalCount: number;
  completedCount: number;
}
