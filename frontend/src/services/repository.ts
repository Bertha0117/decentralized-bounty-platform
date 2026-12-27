import * as api from "@/api";
import { CONTRACTS, RPC_URL, SEPOLIA_CHAIN_ID } from "@/config/network";
import {
  normalizeDispute,
  normalizeProposal,
  normalizeSubmission,
  normalizeTask,
  normalizeVoteRecord,
} from "@/services/normalize";
import { registerAndWaitForTask } from "@/services/taskTransaction";
import { uid } from "@/utils/format";
import { useAppStore } from "@/stores/app";
import { useDemoStore, type TxOutcome } from "@/stores/demo";
import { useToastStore } from "@/stores/toast";
import { useTxStore, type LiveTxController } from "@/stores/tx";
import { useWalletStore } from "@/stores/wallet";
import { pinia } from "@/stores";
import type {
  ActivityPoint,
  ChainEvent,
  DemoFile,
  DisputeInput,
  LiquidityRecord,
  Proposal,
  ProposalInput,
  StakingHistoryItem,
  StakingPool,
  StakingPosition,
  SubmissionInput,
  SwapRecord,
  Task,
  TaskCategory,
  TaskDraftInput,
  TaskStatus,
  TransactionRecord,
  UserProfile,
  VoteSupport,
} from "@/types";
import {
  addLiquidityOnChain,
  approveWorkOnChain,
  cancelTaskOnChain,
  castVoteOnChain,
  claimAfterReviewOnChain,
  claimRewardsOnChain,
  claimTaskOnChain,
  createTaskOnChain,
  delegateOnChain,
  executeProposalOnChain,
  openDisputeOnChain,
  proposeDisputeOnChain,
  removeLiquidityOnChain,
  refundExpiredOnChain,
  stakeOnChain,
  submitWorkOnChain,
  swapOnChain,
  unstakeOnChain,
  unwrapEthOnChain,
  wrapEthOnChain,
} from "@/contracts/operations";

const app = () => useAppStore(pinia);
const wallet = () => useWalletStore(pinia);
const demo = () => useDemoStore(pinia);
const txStore = () => useTxStore(pinia);
const toast = () => useToastStore(pinia);

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("读取头像失败"));
    reader.readAsDataURL(blob);
  });
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toStr(v: unknown, fallback = ""): string {
  return v === null || v === undefined ? fallback : String(v);
}

export interface TaskFilter {
  keyword?: string;
  category?: string;
  chainStatus?: string;
  minBounty?: number;
  maxBounty?: number;
  publishedWithinDays?: number;
  deadlineFilter?: "" | "7d" | "24h" | "expired";
  sort?: "newest" | "bounty" | "deadline" | "oldest";
  page?: number;
  pageSize?: number;
  scope?: "PUBLIC" | "MINE";
}

export interface TaskPage {
  items: Task[];
  total: number;
  page: number;
  pageSize: number;
}

function filterAndSortTasks(list: Task[], filter: TaskFilter): TaskPage {
  const now = Math.floor(Date.now() / 1000);
  let items = list.slice();
  if (filter.keyword?.trim()) {
    const k = filter.keyword.trim().toLowerCase();
    items = items.filter(
      (t) =>
        t.title.toLowerCase().includes(k) ||
        t.description.toLowerCase().includes(k) ||
        t.acceptanceCriteria.toLowerCase().includes(k)
    );
  }
  if (filter.category) items = items.filter((t) => t.category === filter.category);
  if (filter.chainStatus) items = items.filter((t) => t.chainStatus === filter.chainStatus);
  if (typeof filter.minBounty === "number" && filter.minBounty > 0) {
    items = items.filter((t) => Number(t.bountyAmount) / 1e6 >= filter.minBounty!);
  }
  if (typeof filter.maxBounty === "number" && filter.maxBounty > 0) {
    items = items.filter((t) => Number(t.bountyAmount) / 1e6 <= filter.maxBounty!);
  }
  if (filter.publishedWithinDays && filter.publishedWithinDays > 0) {
    const cutoff = Date.now() - filter.publishedWithinDays * 86400_000;
    items = items.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
  }
  if (filter.deadlineFilter === "7d") items = items.filter((t) => t.deadline >= now && t.deadline <= now + 7 * 86400);
  if (filter.deadlineFilter === "24h") items = items.filter((t) => t.deadline >= now && t.deadline <= now + 86400);
  if (filter.deadlineFilter === "expired") items = items.filter((t) => t.deadline < now);
  const sort = filter.sort || "newest";
  if (sort === "bounty") items.sort((a, b) => Number(BigInt(b.bountyAmount) - BigInt(a.bountyAmount)));
  else if (sort === "deadline") items.sort((a, b) => a.deadline - b.deadline);
  else if (sort === "oldest") items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  else items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const pageSize = filter.pageSize || 6;
  const page = Math.max(1, filter.page || 1);
  const total = items.length;
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
}

function computeDemoStats() {
  const d = demo();
  const tasks = d.tasks.filter((t) => t.recordStatus === "PUBLISHED");
  const lockedStatuses: TaskStatus[] = ["Open", "Claimed", "Submitted", "Disputed"];
  let locked = 0n;
  let paid = 0n;
  let refunded = 0n;
  let completed = 0;
  for (const t of tasks) {
    const bounty = BigInt(t.bountyAmount || "0");
    if (t.chainStatus && lockedStatuses.includes(t.chainStatus)) locked += bounty;
    if (t.chainStatus === "Completed") {
      paid += bounty;
      completed += 1;
    }
    if (t.chainStatus === "Cancelled" || t.chainStatus === "Expired") refunded += bounty;
    if (t.chainStatus === "Resolved") {
      completed += 1;
      const workerBps =
        d.proposals.find(
          (p) => t.chainTaskId != null && p.dispute?.taskId === t.chainTaskId && p.state === "Executed"
        )?.dispute?.workerBps ?? 6000;
      const workerPart = (bounty * BigInt(workerBps)) / 10000n;
      paid += workerPart;
      refunded += bounty - workerPart;
    }
  }
  let musdcVolume = 0n;
  let bountyVolume = 0n;
  for (const s of d.swaps) {
    if (s.tokenIn === "mUSDC") musdcVolume += BigInt(s.amountIn);
    else bountyVolume += BigInt(s.amountIn);
  }
  return {
    taskCount: tasks.length,
    completedCount: completed,
    publishedTaskCount: tasks.length,
    claimedTaskCount: tasks.filter((t) => Boolean(t.worker)).length,
    lockedBountyAmount: locked.toString(),
    workerPaidAmount: paid.toString(),
    publisherRefundAmount: refunded.toString(),
    swapCount: d.swaps.length,
    swapInputVolume: { mUSDC: musdcVolume.toString(), BOUNTY: bountyVolume.toString() },
    proposalCount: d.proposals.length,
    sync: app().sync,
  };
}

function taskToChainEvent(task: Task, e: Task["events"][number]): ChainEvent {
  return {
    id: e.id,
    chainId: SEPOLIA_CHAIN_ID,
    txHash: e.txHash,
    blockNumber: e.blockNumber,
    blockHash: "0x" + e.txHash.slice(2),
    blockTime: Math.floor(new Date(e.time).getTime() / 1000),
    logIndex: 0,
    contract: "BountyEscrow",
    contractAddress: CONTRACTS.BountyEscrow,
    event: e.event,
    actor: e.actor || task.publisher,
    recipient: task.worker || task.publisher,
    chainTaskId: task.chainTaskId,
    proposalId: null,
    data: { title: e.title, detail: e.detail },
  };
}

interface DemoActionStep {
  label: string;
  detail?: string;
}

async function demoAction<T extends TxOutcome>(
  title: string,
  subtitle: string,
  steps: DemoActionStep[],
  action: () => T | Promise<T>,
  successMessage?: string
): Promise<{ ok: boolean; error?: string; result?: T }> {
  const res = await txStore().runDemo({ title, subtitle, steps, action });
  if (res.ok) {
    toast().success(title + "成功", successMessage || "交易已确认，链上状态已更新");
  } else {
    toast().error(title + "失败", res.error || "请检查输入后重试");
  }
  return res;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function friendlyLiveError(e: unknown): string {
  const raw = errorMessage(e);
  if (/could not coalesce error|failed to fetch|sepolia\.infura\.io/i.test(raw)) {
    return (
      "MetaMask 当前使用的 Sepolia RPC 无法连接。请打开 MetaMask → 网络 → Sepolia → 编辑 RPC URL，改为 " +
      RPC_URL +
      " 后重试。"
    );
  }
  return raw;
}

async function liveAction<T extends { txHash: string; blockNumber?: number | null }>(
  title: string,
  subtitle: string,
  steps: DemoActionStep[],
  run: (ctrl: LiveTxController) => Promise<T>
): Promise<{ ok: boolean; error?: string; result?: T }> {
  const tx = txStore();
  tx.start({ title, subtitle, steps, confirmations: app().sync.confirmationsRequired || 3 });
  const ctrl = tx.liveController();
  try {
    const res = await run(ctrl);
    tx.succeed(res.txHash, res.blockNumber ?? null);
    toast().success(title + "成功", "交易已确认，链上状态已更新");
    return { ok: true, result: res };
  } catch (e: unknown) {
    const msg = friendlyLiveError(e);
    tx.fail(msg);
    toast().error(title + "失败", msg);
    return { ok: false, error: msg };
  }
}

function requireAddress(): string {
  const address = wallet().address;
  if (!address) throw new Error("请先连接钱包");
  return address;
}

async function registerAndWait(taskId: string, action: string, txHash: string, snapshotId?: string) {
  return registerAndWaitForTask(taskId, action, txHash, snapshotId, api);
}

export const repository = {
  isDemo(): boolean {
    return app().mode === "demo";
  },

  // ---------- 读取 ----------
  async getHomeData() {
    if (app().mode === "demo") {
      const d = demo();
      const published = d.publishedTasks;
      const events = published
        .flatMap((t) => t.events.map((e) => ({ ...e, taskTitle: t.title, taskId: t.id })))
        .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
        .slice(0, 5);
      const openFirst = published.slice().sort((a, b) => {
        const rank = (t: Task) => (t.chainStatus === "Open" ? 0 : t.chainStatus === "Claimed" ? 1 : t.chainStatus === "Submitted" ? 2 : 3);
        return rank(a) - rank(b) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      const hotTasks = published
        .filter((t) => t.chainStatus === "Open" || t.chainStatus === "Claimed" || t.chainStatus === "Submitted")
        .slice()
        .sort((a, b) => Number(BigInt(b.bountyAmount) - BigInt(a.bountyAmount)))
        .slice(0, 3);
      return {
        stats: computeDemoStats(),
        latestTasks: clone(openFirst.slice(0, 3)),
        hotTasks: clone(hotTasks),
        pool: clone(d.pool),
        activity: clone(d.activity.slice(-7)),
        events: clone(events),
        sync: app().sync,
      };
    }
    const [stats, tasks, pool, activity, events, sync] = await Promise.all([
      api.getStatsOverview().catch(() => null),
      api.getTasks({ page: 1, pageSize: 3 }).catch(() => ({ items: [], total: 0, page: 1, pageSize: 3 })),
      api.getAmmPool().catch(() => null),
      api.getStatsActivity({ scope: "PUBLIC", days: 7 }).catch(() => null),
      api.getChainEvents({ page: 1, pageSize: 5 }).catch(() => ({ items: [] as ChainEvent[] })),
      api.getSyncStatus().catch(() => app().sync),
    ]);
    const s = stats || ({} as api.StatisticsOverviewResult);
    return {
      stats: {
        taskCount: toNum(s.taskCount),
        completedCount: toNum((s.taskStatusCounts || {})["Completed"]) + toNum((s.taskStatusCounts || {})["Resolved"]),
        publishedTaskCount: toNum(s.publishedTaskCount),
        claimedTaskCount: toNum(s.claimedTaskCount),
        lockedBountyAmount: toStr(s.lockedBountyAmount, "0"),
        workerPaidAmount: toStr(s.workerPaidAmount, "0"),
        publisherRefundAmount: toStr(s.publisherRefundAmount, "0"),
        swapCount: toNum(s.swapCount),
        swapInputVolume: {
          mUSDC: toStr(s.swapInputVolume?.mUSDC, "0"),
          BOUNTY: toStr(s.swapInputVolume?.BOUNTY, "0"),
        },
        proposalCount: toNum(s.proposalCount),
        sync: s.sync || sync,
      },
      latestTasks: (tasks.items || []).map((t) => normalizeTask(t as Record<string, any>)),
      hotTasks: (tasks.items || [])
        .map((t) => normalizeTask(t as Record<string, any>))
        .sort((a, b) => Number(BigInt(b.bountyAmount) - BigInt(a.bountyAmount))),
      pool: pool ? mapLivePool(pool) : clone(demo().pool),
      activity: (activity?.items || []).map(normalizeActivity),
      events: (events.items || []).slice(0, 5),
      sync,
    };
  },

  async getPublishedTasks(filter: TaskFilter = {}): Promise<TaskPage> {
    if (app().mode === "demo") {
      return clone(filterAndSortTasks(demo().publishedTasks, filter));
    }
    const res = await api.getTasks({
      page: filter.page,
      pageSize: filter.pageSize,
      keyword: filter.keyword,
      category: filter.category,
      chainStatus: filter.chainStatus,
      scope: filter.scope || "PUBLIC",
    });
    const items = (res.items || []).map((t) => normalizeTask(t as Record<string, any>));
    return { items, total: toNum(res.total, items.length), page: toNum(res.page, 1), pageSize: toNum(res.pageSize, filter.pageSize || 6) };
  },

  async getTaskById(id: string): Promise<Task> {
    if (app().mode === "demo") {
      const task = demo().taskById(String(id));
      if (!task) throw new Error("任务不存在");
      return clone(task);
    }
    const raw = await api.getTask(id);
    const task = normalizeTask(raw as Record<string, any>);
    const [subs, disputes, events] = await Promise.all([
      api.getSubmissions(id).catch(() => []),
      api.getDisputes(id).catch(() => []),
      task.chainTaskId
        ? api.getChainEvents({ chainTaskId: String(task.chainTaskId), pageSize: 100 }).catch(() => ({ items: [] as ChainEvent[] }))
        : Promise.resolve({ items: [] as ChainEvent[] }),
    ]);
    task.submissions = (subs || []).map((s) => normalizeSubmission(s as Record<string, any>));
    task.disputes = (disputes || []).map((d) => normalizeDispute(d as Record<string, any>));
    task.events = (events.items || [])
      .slice()
      .reverse()
      .map((e: ChainEvent) => ({
        id: String(e.id),
        event: e.event,
        title: eventTitle(e.event),
        detail: describeEvent(e),
        txHash: e.txHash,
        blockNumber: toNum(e.blockNumber),
        time: new Date(toNum(e.blockTime) * 1000).toISOString(),
        actor: e.actor,
      }));
    return task;
  },

  async getDrafts(): Promise<Task[]> {
    const address = wallet().address;
    if (!address) return [];
    if (app().mode === "demo") {
      return clone(demo().tasks.filter((t) => t.recordStatus === "DRAFT" && t.publisher.toLowerCase() === address.toLowerCase()));
    }
    const res = await api.getTasks({ scope: "MINE", recordStatus: "DRAFT", pageSize: 50 });
    return (res.items || []).map((t) => normalizeTask(t as Record<string, any>));
  },

  async getMyTasks(): Promise<Task[]> {
    const address = wallet().address;
    if (!address) return [];
    if (app().mode === "demo") {
      return clone(
        demo()
          .tasks.filter(
            (t) =>
              t.publisher.toLowerCase() === address.toLowerCase() ||
              (t.worker && t.worker.toLowerCase() === address.toLowerCase())
          )
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      );
    }
    const res = await api.getTasks({ scope: "MINE", pageSize: 100 });
    return (res.items || []).map((t) => normalizeTask(t as Record<string, any>));
  },

  async getAmmData() {
    if (app().mode === "demo") {
      const d = demo();
      return { pool: clone(d.pool), swaps: clone(d.swaps), liquidityOps: clone(d.liquidityOps) };
    }
    const [poolRaw, history] = await Promise.all([api.getAmmPool().catch(() => null), api.getAmmHistory({ pageSize: 100 }).catch(() => ({ items: [] }))]);
    const mapped = mapAmmHistory((history.items || []) as Record<string, any>[], poolRaw?.token0);
    return {
      pool: poolRaw ? mapLivePool(poolRaw) : clone(demo().pool),
      swaps: mapped.swaps,
      liquidityOps: mapped.liquidityOps,
      liveHistory: history.items || [],
    };
  },

  async getStakingData() {
    const address = wallet().address;
    if (app().mode === "demo") {
      const d = demo();
      return {
        position: clone(address ? d.stakingOf(address) : { staked: "0", earned: "0", duration: 0 }) as StakingPosition,
        pool: clone(d.stakingPool) as StakingPool,
        history: clone(d.stakingHistory.filter((h) => !address || h.wallet.toLowerCase() === address.toLowerCase())) as StakingHistoryItem[],
      };
    }
    const [summary, history] = await Promise.all([
      api.getStakingSummary().catch(() => null),
      api.getStakingHistory({ pageSize: 50 }).catch(() => ({ items: [] })),
    ]);
    return {
      position: {
        staked: toStr(summary?.stakedBalance, "0"),
        earned: toStr(summary?.earned, "0"),
        duration: toNum(summary?.stakingDuration),
      } as StakingPosition,
      pool: {
        totalStaked: toStr(summary?.totalStaked, "0"),
        availableRewards: toStr(summary?.availableRewards, "0"),
        aprBps: toNum(summary?.aprBps, 1250),
      } as StakingPool,
      history: (history.items || []).map((raw: Record<string, any>) => {
        const data = raw.data && typeof raw.data === "object" ? raw.data : {};
        const event = toStr(raw.event);
        const kind: StakingHistoryItem["kind"] =
          event === "Unstaked"
            ? "unstake"
            : event === "RewardPaid"
              ? "claim"
              : event === "RewardsFunded"
                ? "fund"
                : "stake";
        return {
          id: toStr(raw.id),
          wallet: toStr(data.user ?? data.funder ?? raw.recipient ?? raw.actor),
          kind,
          amount: toStr(data.amount ?? raw.amount, "0"),
          txHash: toStr(raw.txHash),
          time: chainEventTime(raw),
        };
      }) as StakingHistoryItem[],
    };
  },

  async getAssetsData() {
    const address = wallet().address;
    if (app().mode === "demo") {
      const d = demo();
      const bal = d.balanceOf(address);
      return {
        walletAddress: address || "",
        nativeBalance: bal.native,
        tokens: [
          { address: CONTRACTS.MockUSDC, symbol: "mUSDC", name: "Mock USDC", decimals: 6, balance: bal.musdc },
          { address: CONTRACTS.BountyToken, symbol: "BOUNTY", name: "Bounty Token", decimals: 18, balance: bal.bounty },
          { address: CONTRACTS.WETH, symbol: "WETH", name: "Wrapped Ether", decimals: 18, balance: bal.weth || "0" },
          { address: CONTRACTS.AMMPair, symbol: "LP", name: "BOUNTY / mUSDC LP", decimals: 18, balance: bal.lp },
        ],
        asOfBlock: app().sync.lastSyncedBlock,
      };
    }
    const res = await api.getUserAssets();
    return {
      walletAddress: res.walletAddress,
      nativeBalance: toStr(res.nativeBalance, "0"),
      tokens: (res.tokens || []).map((t) => ({
        address: t.address,
        symbol: t.symbol,
        name: t.symbol,
        decimals: toNum(t.decimals),
        balance: toStr(t.balance, "0"),
      })),
      asOfBlock: res.asOfBlock,
    };
  },

  async getTransactions(onlyMine = false): Promise<TransactionRecord[]> {
    const address = wallet().address;
    if (app().mode === "demo") {
      const list = demo().transactions.slice();
      return clone(onlyMine && address ? list.filter((t) => t.wallet.toLowerCase() === address.toLowerCase()) : list);
    }
    const [regs, txs] = await Promise.all([
      api.getRegistrations({ pageSize: 50 }).catch(() => ({ items: [] })),
      api.getTransactions({ pageSize: 50 }).catch(() => ({ items: [] })),
    ]);
    const out: TransactionRecord[] = [];
    for (const r of regs.items || []) {
      const rec = r as Record<string, any>;
      out.push({
        id: "reg-" + toStr(rec.id),
        wallet: address || "",
        action: (rec.action || "CREATE") as TransactionRecord["action"],
        title: "任务交易 · " + toStr(rec.action),
        status: (rec.status || "PENDING") as TransactionRecord["status"],
        txHash: toStr(rec.txHash),
        blockNumber: toNullableNum(rec.blockNumber),
        time: toStr(rec.createdAt, new Date().toISOString()),
        detail: rec.failureReason ? String(rec.failureReason) : undefined,
      });
    }
    for (const t of txs.items || []) {
      const rec = t as Record<string, any>;
      out.push({
        id: "tx-" + toStr(rec.id || rec.txHash),
        wallet: toStr(rec.walletAddress || address || ""),
        action: (rec.type || "SWAP") as TransactionRecord["action"],
        title: toStr(rec.type, "链上交易"),
        status: "CONFIRMED",
        txHash: toStr(rec.txHash),
        blockNumber: toNullableNum(rec.blockNumber),
        time: toStr(rec.createdAt || rec.blockTime, new Date().toISOString()),
      });
    }
    return out.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  },

  async getChainData() {
    if (app().mode === "demo") {
      const d = demo();
      const tasks = d.publishedTasks;
      const events = tasks
        .flatMap((t) => t.events.map((e) => taskToChainEvent(t, e)))
        .sort((a, b) => b.blockTime - a.blockTime);
      for (const p of d.proposals) {
        for (const v of p.votes) {
          events.push({
            id: "ev-vote-" + p.id + "-" + v.voter,
            chainId: SEPOLIA_CHAIN_ID,
            txHash: v.txHash,
            blockNumber: app().sync.lastSyncedBlock - 1,
            blockHash: "0x" + v.txHash.slice(2),
            blockTime: Math.floor(new Date(v.time).getTime() / 1000),
            logIndex: 0,
            contract: "BountyGovernor",
            contractAddress: CONTRACTS.BountyGovernor,
            event: "VoteCast",
            actor: v.voter,
            recipient: "",
            chainTaskId: null,
            proposalId: p.id,
            data: { support: v.support, weight: v.weight },
          });
        }
      }
      events.sort((a, b) => b.blockTime - a.blockTime);
      return {
        sync: app().sync,
        tasks: clone(tasks.map((t) => ({ ...t, offchainTaskId: t.id }))),
        events: events.slice(0, 80),
        transactions: clone(d.transactions),
      };
    }
    const [sync, tasks, events, regs] = await Promise.all([
      api.getSyncStatus().catch(() => app().sync),
      api.getChainTasks({ pageSize: 50 }).catch(() => ({ items: [] })),
      api.getChainEvents({ pageSize: 100 }).catch(() => ({ items: [] as ChainEvent[] })),
      api.getRegistrations({ pageSize: 50 }).catch(() => ({ items: [] })),
    ]);
    return {
      sync,
      tasks: (tasks.items || []).map((t) => normalizeTask(t as Record<string, any>)),
      events: events.items || [],
      transactions: (regs.items || []).map((r: Record<string, any>) => ({
        id: "reg-" + toStr(r.id),
        wallet: wallet().address || "",
        action: (r.action || "CREATE") as TransactionRecord["action"],
        title: "任务交易 · " + toStr(r.action),
        status: (r.status || "PENDING") as TransactionRecord["status"],
        txHash: toStr(r.txHash),
        blockNumber: toNullableNum(r.blockNumber),
        time: toStr(r.createdAt, new Date().toISOString()),
        detail: r.failureReason ? String(r.failureReason) : undefined,
      })) as TransactionRecord[],
    };
  },

  async getProposals(): Promise<Proposal[]> {
    if (app().mode === "demo") return clone(demo().proposals);
    const res = await api.getDaoProposals({ pageSize: 50 });
    const list = (res.items || []).map((p) => normalizeProposal(p as Record<string, any>));
    for (const p of list) {
      if (!p.votes.length) {
        const votes = await api.getDaoProposalVotes(p.id).catch(() => ({ items: [] }));
        p.votes = (votes.items || []).map((vote) =>
          normalizeVoteRecord(vote as Record<string, any>)
        );
      }
    }
    return list;
  },

  async getProposalById(id: string): Promise<{ proposal: Proposal; task: Task | null }> {
    if (app().mode === "demo") {
      const p = demo().proposalById(String(id));
      if (!p) throw new Error("提案不存在");
      const task = p.dispute ? demo().taskByChainId(p.dispute.taskId) || null : null;
      return { proposal: clone(p), task: task ? clone(task) : null };
    }
    const raw = await api.getDaoProposal(String(id));
    const proposal = normalizeProposal(raw as Record<string, any>);
    if (!proposal.votes.length) {
      const votes = await api.getDaoProposalVotes(String(id)).catch(() => ({ items: [] }));
      proposal.votes = (votes.items || []).map((vote) =>
        normalizeVoteRecord(vote as Record<string, any>)
      );
    }
    let task: Task | null = null;
    if (proposal.dispute) {
      const chainTasks = await api.getChainTasks({ pageSize: 100 }).catch(() => ({ items: [] as Task[] }));
      const match = (chainTasks.items || []).find((t) => Number((t as Record<string, any>).chainTaskId) === proposal.dispute?.taskId);
      if (match) {
        const anyTask = match as Record<string, any>;
        if (anyTask.offchainTaskId) {
          task = await repository.getTaskById(String(anyTask.offchainTaskId)).catch(() => normalizeTask(anyTask));
        } else {
          task = normalizeTask(anyTask);
        }
      }
    }
    return { proposal, task };
  },

  async getVotingPower() {
    const address = wallet().address;
    if (app().mode === "demo") {
      const d = demo();
      const votes = d.votingPowerOf(address);
      const delegate = address ? d.delegates[address] || address : "";
      return {
        delegate,
        votes,
        proposalThreshold: "100000000000000000000",
        meetsCurrentProposalThreshold: BigInt(votes) >= 100n * 10n ** 18n,
        asOfBlock: app().sync.lastSyncedBlock,
      };
    }
    return api.getDaoVotingPower();
  },

  async getProfileData() {
    const address = wallet().address;
    if (app().mode === "demo") {
      const d = demo();
      const tasks = d.tasks.filter(
        (t) => address && (t.publisher.toLowerCase() === address.toLowerCase() || (t.worker && t.worker.toLowerCase() === address.toLowerCase()))
      );
      const profile = d.profileOf(address);
      const persona = d.personaByAddress(address);
      return {
        profile: clone(profile) as UserProfile,
        persona: persona ? clone(persona) : null,
        tasks: clone(tasks),
        transactions: clone(address ? d.transactions.filter((t) => t.wallet.toLowerCase() === address.toLowerCase()) : []),
        stakingHistory: clone(address ? d.stakingHistory.filter((h) => h.wallet.toLowerCase() === address.toLowerCase()) : []),
        proposals: clone(d.proposals),
        votingPower: d.votingPowerOf(address),
        swaps: clone(address ? d.swaps.filter((s) => s.wallet.toLowerCase() === address.toLowerCase()) : []),
        activity: clone(d.activity),
        stats: computeDemoStats(),
      };
    }
    const [profile, statsMe, tasks, transactions, proposals, activity] = await Promise.all([
      api.getProfile().catch(() => null),
      api.getStatsMe().catch(() => null),
      repository.getMyTasks().catch(() => [] as Task[]),
      repository.getTransactions(true).catch(() => [] as TransactionRecord[]),
      repository.getProposals().catch(() => [] as Proposal[]),
      api.getStatsActivity({ scope: "MINE", days: 14 }).catch(() => ({ items: [] as ActivityPoint[] })),
    ]);
    return {
      profile: {
        address: address || "",
        nickname: toStr(profile?.nickname, wallet().displayName),
        bio: toStr(profile?.bio, ""),
        avatarFileId: profile?.avatarFileId ?? null,
        avatarDataUrl: undefined,
        joinedAt: toStr(profile?.createdAt, new Date().toISOString()),
      } as UserProfile,
      persona: file_persona(address),
      tasks,
      transactions,
      stakingHistory: [] as StakingHistoryItem[],
      proposals,
      votingPower: "0",
      swaps: [] as SwapRecord[],
      activity: activity.items || [],
      stats: statsMe || {},
    };
  },

  async getActivity(days = 14) {
    if (app().mode === "demo") return clone(demo().activity.slice(-days));
    const res = await api.getStatsActivity({ scope: "PUBLIC", days });
    return (res.items || []).map(normalizeActivity);
  },

  async getAvatarDataUrl(fileId?: string | null): Promise<string | undefined> {
    if (!fileId) return undefined;
    const blob = await api.getFileContentBlob(fileId);
    return blobToDataUrl(blob);
  },

  // ---------- 任务操作 ----------
  async claimTask(taskId: string) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("领取任务", "任务 #" + taskId, [
        { label: "调用 BountyEscrow.claimTask", detail: "等待钱包签名" },
        { label: "写入领取者与任务状态", detail: "记录 worker 地址" },
        { label: "等待区块确认", detail: "Sepolia 需要 3 个确认" },
      ], () => demo().claimTask(taskId, address), "任务已进入进行中状态");
    }
    return liveAction("领取任务", "任务 #" + taskId, [
      { label: "调用 BountyEscrow.claimTask", detail: "请在 MetaMask 中确认" },
      { label: "登记交易并等待确认", detail: "后端核验收据与事件" },
    ], async (ctrl) => {
      const task = await repository.getTaskById(taskId);
      if (!task.chainTaskId) throw new Error("任务缺少 chainTaskId");
      ctrl.setStep(0);
      const res = await claimTaskOnChain(task.chainTaskId);
      ctrl.setStep(1);
      await registerAndWait(taskId, "CLAIM", res.txHash);
      return res;
    });
  },

  async submitWork(taskId: string, input: SubmissionInput) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("提交成果", "任务 #" + taskId, [
        { label: "保存不可变成果快照", detail: "计算 resultHash 与文件摘要" },
        { label: "调用 BountyEscrow.submitWork", detail: "原样传入 resultHash" },
        { label: "等待区块确认", detail: "提交后进入 3 天审核期" },
      ], () => demo().submitWork(taskId, address, input), "成果已上链，进入审核期");
    }
    return liveAction("提交成果", "任务 #" + taskId, [
      { label: "保存成果快照", detail: "上传文件并计算摘要" },
      { label: "调用 submitWork(resultHash)", detail: "请在 MetaMask 中确认" },
      { label: "登记交易并等待确认", detail: "后端核对快照与事件" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const fileIds: string[] = [];
      for (const file of input.files || []) {
        const uploaded = await api.uploadFile(file);
        fileIds.push(String(uploaded.id));
      }
      const snapshot = await api.createSubmission(taskId, { description: input.description, repositoryUrl: input.repositoryUrl, fileIds });
      const resultHash = toStr(snapshot.resultHash);
      const task = await repository.getTaskById(taskId);
      if (!task.chainTaskId) throw new Error("任务缺少 chainTaskId");
      ctrl.setStep(1);
      const res = await submitWorkOnChain(task.chainTaskId, resultHash);
      ctrl.setStep(2);
      await registerAndWait(taskId, "SUBMIT", res.txHash, toStr(snapshot.id));
      return res;
    });
  },

  async approveWork(taskId: string) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("验收通过", "任务 #" + taskId, [
        { label: "调用 BountyEscrow.approveWork", detail: "等待钱包签名" },
        { label: "释放托管赏金", detail: "mUSDC 转入开发者余额" },
        { label: "等待区块确认", detail: "记录 TaskCompleted 事件" },
      ], () => demo().approveWork(taskId, address), "赏金已支付给开发者");
    }
    return liveAction("验收通过", "任务 #" + taskId, [
      { label: "调用 BountyEscrow.approveWork", detail: "请在 MetaMask 中确认" },
      { label: "登记交易并等待确认", detail: "后端核验资金支付事件" },
    ], async (ctrl) => {
      const task = await repository.getTaskById(taskId);
      if (!task.chainTaskId) throw new Error("任务缺少 chainTaskId");
      ctrl.setStep(0);
      const res = await approveWorkOnChain(task.chainTaskId);
      ctrl.setStep(1);
      await registerAndWait(taskId, "APPROVE", res.txHash);
      return res;
    });
  },

  async claimAfterReview(taskId: string) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("领取到期赏金", "任务 #" + taskId, [
        { label: "调用 BountyEscrow.claimAfterReview", detail: "审核期已结束" },
        { label: "领取全部托管赏金", detail: "mUSDC 转入开发者余额" },
        { label: "等待区块确认", detail: "记录 TaskCompleted 事件" },
      ], () => demo().claimAfterReview(taskId, address), "到期赏金已领取");
    }
    return liveAction("领取到期赏金", "任务 #" + taskId, [
      { label: "调用 BountyEscrow.claimAfterReview", detail: "请在 MetaMask 中确认" },
      { label: "登记交易并等待确认", detail: "后端核验支付事件" },
    ], async (ctrl) => {
      const task = await repository.getTaskById(taskId);
      if (!task.chainTaskId) throw new Error("任务缺少 chainTaskId");
      ctrl.setStep(0);
      const res = await claimAfterReviewOnChain(task.chainTaskId);
      ctrl.setStep(1);
      await registerAndWait(taskId, "CLAIM_AFTER_REVIEW", res.txHash);
      return res;
    });
  },

  async cancelTask(taskId: string) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("取消任务", "任务 #" + taskId, [
        { label: "调用 BountyEscrow.cancelTask", detail: "等待钱包签名" },
        { label: "退还托管赏金", detail: "mUSDC 退回发布者余额" },
        { label: "等待区块确认", detail: "记录 TaskCancelled 事件" },
      ], () => demo().cancelTask(taskId, address), "任务已取消，赏金已退还");
    }
    return liveAction("取消任务", "任务 #" + taskId, [
      { label: "调用 BountyEscrow.cancelTask", detail: "请在 MetaMask 中确认" },
      { label: "登记交易并等待确认", detail: "后端核验退款事件" },
    ], async (ctrl) => {
      const task = await repository.getTaskById(taskId);
      if (!task.chainTaskId) throw new Error("任务缺少 chainTaskId");
      ctrl.setStep(0);
      const res = await cancelTaskOnChain(task.chainTaskId);
      ctrl.setStep(1);
      await registerAndWait(taskId, "CANCEL", res.txHash);
      return res;
    });
  },

  async refundExpired(taskId: string) {
    requireAddress();
    if (app().mode === "demo") {
      return demoAction("触发过期退款", "任务 #" + taskId, [
        { label: "调用 BountyEscrow.refundExpired", detail: "链上时间已超过 deadline" },
        { label: "退还托管赏金", detail: "mUSDC 退回发布者余额" },
        { label: "等待区块确认", detail: "记录 TaskExpired 事件" },
      ], () => demo().refundExpired(taskId, wallet().address!), "过期赏金已退回发布者");
    }
    return liveAction("触发过期退款", "任务 #" + taskId, [
      { label: "调用 BountyEscrow.refundExpired", detail: "请在 MetaMask 中确认" },
      { label: "登记交易并等待确认", detail: "后端核验退款事件" },
    ], async (ctrl) => {
      const task = await repository.getTaskById(taskId);
      if (!task.chainTaskId) throw new Error("任务缺少 chainTaskId");
      ctrl.setStep(0);
      const res = await refundExpiredOnChain(task.chainTaskId);
      ctrl.setStep(1);
      await registerAndWait(taskId, "REFUND_EXPIRED", res.txHash);
      return res;
    });
  },

  async openDispute(taskId: string, input: DisputeInput) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("发起争议", "任务 #" + taskId, [
        { label: "保存不可变证据快照", detail: "计算 evidenceHash" },
        { label: "调用 BountyEscrow.openDispute", detail: "冻结托管赏金" },
        { label: "创建 DAO 仲裁提案", detail: "进入 BOUNTY 持有者投票" },
      ], () => demo().openDispute(taskId, address, input), "赏金已冻结，并生成仲裁提案");
    }
    return liveAction("发起争议", "任务 #" + taskId, [
      { label: "保存证据快照", detail: "计算 evidenceHash" },
      { label: "调用 openDispute(evidenceHash)", detail: "请在 MetaMask 中确认" },
      { label: "登记交易并等待确认", detail: "后端核验 DisputeOpened 事件" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const fileIds: string[] = [];
      for (const file of input.files || []) {
        const uploaded = await api.uploadFile(file);
        fileIds.push(String(uploaded.id));
      }
      const snapshot = await api.createDispute(taskId, { reason: input.reason, fileIds });
      const evidenceHash = toStr(snapshot.evidenceHash);
      const task = await repository.getTaskById(taskId);
      if (!task.chainTaskId) throw new Error("任务缺少 chainTaskId");
      ctrl.setStep(1);
      const res = await openDisputeOnChain(task.chainTaskId, evidenceHash);
      ctrl.setStep(2);
      await registerAndWait(taskId, "OPEN_DISPUTE", res.txHash, toStr(snapshot.id));
      return res;
    });
  },

  async saveDraft(input: TaskDraftInput, existingId?: string): Promise<Task> {
    const address = requireAddress();
    if (app().mode === "demo") {
      const task = demo().saveDraft(address, input, existingId);
      return clone(task);
    }
    const payload = {
      chainId: String(SEPOLIA_CHAIN_ID),
      escrowAddress: CONTRACTS.BountyEscrow,
      title: input.title,
      description: input.description,
      category: input.category,
      bountyAmount: input.bountyAmount,
      deadline: input.deadline,
      acceptanceCriteria: input.acceptanceCriteria,
      attachmentIds: input.attachmentIds,
    };
    if (existingId) {
      const existing = await api.getTask(existingId);
      return normalizeTask((await api.updateTask(existingId, { ...payload, version: (existing as Record<string, any>).version ?? 1 })) as Record<string, any>);
    }
    return normalizeTask((await api.createTask(payload)) as Record<string, any>);
  },

  async publishTask(input: TaskDraftInput, existingId?: string) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("发布任务", "托管赏金并写入 BountyEscrow", [
        { label: "保存任务草稿", detail: "生成 metadataId" },
        { label: "授权 mUSDC 给 BountyEscrow", detail: "MockUSDC.approve" },
        { label: "调用 createTask 并等待确认", detail: "托管赏金，记录 TaskCreated" },
      ], () => {
        const draft = demo().saveDraft(address, input, existingId);
        return demo().publishTaskDraft(address, draft.id);
      }, "任务已出现在任务大厅");
    }
    return liveAction("发布任务", "托管赏金并写入 BountyEscrow", [
      { label: "保存任务草稿", detail: "生成 metadataId" },
      { label: "授权 mUSDC 给 BountyEscrow", detail: "请在 MetaMask 中确认授权" },
      { label: "调用 createTask 并等待确认", detail: "托管赏金，记录 TaskCreated" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const draft = await repository.saveDraft(input, existingId);
      ctrl.setStep(1);
      ctrl.setStep(2);
      const res = await createTaskOnChain(draft.metadataId, BigInt(draft.bountyAmount), draft.deadline);
      await registerAndWait(draft.id, "CREATE", res.txHash);
      return res;
    });
  },

  async uploadAttachment(file: File): Promise<DemoFile> {
    if (app().mode === "demo") {
      return { id: uid("file"), name: file.name, size: file.size };
    }
    const res = await api.uploadFile(file);
    return { id: toStr(res.id), name: toStr(res.originalName, file.name), size: toNum(res.sizeBytes, file.size) };
  },

  // ---------- AMM ----------
  async swapTokens(tokenIn: "mUSDC" | "BOUNTY", amountIn: bigint, slippageBps: number) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("代币兑换", tokenIn + " → " + (tokenIn === "mUSDC" ? "BOUNTY" : "mUSDC"), [
        { label: "授权 AMMRouter 使用 " + tokenIn, detail: "MockUSDC / BOUNTY approve" },
        { label: "调用 swapExactTokensForTokens", detail: "设置最低输出保护" },
        { label: "等待区块确认", detail: "更新池子储备与余额" },
      ], () => demo().swap(address, tokenIn, amountIn, slippageBps), "兑换成功，余额已更新");
    }
    return liveAction("代币兑换", tokenIn + " → " + (tokenIn === "mUSDC" ? "BOUNTY" : "mUSDC"), [
      { label: "获取报价并授权 AMMRouter", detail: "请在 MetaMask 中确认授权" },
      { label: "调用 swapExactTokensForTokens", detail: "带滑点保护与截止时间" },
      { label: "等待交易确认", detail: "价格以链上成交为准" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      ctrl.setStep(1);
      const res = await swapOnChain(tokenIn, amountIn, slippageBps);
      ctrl.setStep(2);
      return res;
    });
  },

  async wrapEth(amount: bigint) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("包装 WETH", "ETH → WETH", [
        { label: "调用 WETH.deposit", detail: "ETH 与 WETH 按 1:1 包装" },
        { label: "等待交易确认", detail: "WETH 余额增加" },
      ], () => demo().wrapEth(address, amount), "WETH 已到账");
    }
    return liveAction("包装 WETH", "ETH → WETH", [
      { label: "调用 WETH.deposit", detail: "请在 MetaMask 中确认 ETH 数量" },
      { label: "等待交易确认", detail: "WETH 余额增加" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const res = await wrapEthOnChain(amount);
      ctrl.setStep(1);
      return res;
    });
  },

  async unwrapEth(amount: bigint) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("赎回 WETH", "WETH → ETH", [
        { label: "调用 WETH.withdraw", detail: "销毁 WETH 并返还等额 ETH" },
        { label: "等待交易确认", detail: "原生 ETH 余额增加" },
      ], () => demo().unwrapEth(address, amount), "ETH 已到账");
    }
    return liveAction("赎回 WETH", "WETH → ETH", [
      { label: "调用 WETH.withdraw", detail: "请在 MetaMask 中确认赎回数量" },
      { label: "等待交易确认", detail: "原生 ETH 余额增加" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const res = await unwrapEthOnChain(amount);
      ctrl.setStep(1);
      return res;
    });
  },

  async addLiquidity(amountMusdc: bigint, amountBounty: bigint) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("添加流动性", "BOUNTY / mUSDC", [
        { label: "按池子比例匹配两种代币", detail: "quoteLiquidity" },
        { label: "授权 mUSDC 与 BOUNTY", detail: "等待钱包签名" },
        { label: "调用 addLiquidity 并确认", detail: "获得 LP 份额" },
      ], () => demo().addLiquidity(address, amountMusdc, amountBounty), "LP 份额已到账");
    }
    return liveAction("添加流动性", "BOUNTY / mUSDC", [
      { label: "按池子比例匹配两种代币", detail: "读取链上储备" },
      { label: "授权两种代币并调用 addLiquidity", detail: "请在 MetaMask 中确认" },
      { label: "等待交易确认", detail: "获得 LP 份额" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      ctrl.setStep(1);
      const res = await addLiquidityOnChain(amountMusdc, amountBounty);
      ctrl.setStep(2);
      return res;
    });
  },

  async removeLiquidity(lpAmount: bigint) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("移除流动性", "BOUNTY / mUSDC", [
        { label: "授权 AMMRouter 销毁 LP", detail: "Pair.approve" },
        { label: "调用 removeLiquidity", detail: "按池子比例返还两种代币" },
        { label: "等待区块确认", detail: "更新余额与储备" },
      ], () => demo().removeLiquidity(address, lpAmount), "两种代币已返还到余额");
    }
    return liveAction("移除流动性", "BOUNTY / mUSDC", [
      { label: "授权 AMMRouter 销毁 LP", detail: "请在 MetaMask 中确认" },
      { label: "调用 removeLiquidity", detail: "按池子比例返还两种代币" },
      { label: "等待交易确认", detail: "更新余额与储备" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      ctrl.setStep(1);
      const res = await removeLiquidityOnChain(lpAmount);
      ctrl.setStep(2);
      return res;
    });
  },

  // ---------- 质押 ----------
  async stake(amount: bigint) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("质押 BOUNTY", "Staking", [
        { label: "授权 Staking 使用 BOUNTY", detail: "BOUNTY.approve" },
        { label: "调用 Stake", detail: "质押数量写入合约" },
        { label: "等待区块确认", detail: "开始累计质押收益" },
      ], () => demo().stake(address, amount), "质押成功");
    }
    return liveAction("质押 BOUNTY", "Staking", [
      { label: "授权 Staking 使用 BOUNTY", detail: "请在 MetaMask 中确认授权" },
      { label: "调用 Stake", detail: "等待交易确认" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      ctrl.setStep(1);
      return stakeOnChain(amount);
    });
  },

  async unstake(amount: bigint) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("解除质押", "Staking", [
        { label: "调用 Staking.unstake", detail: "等待钱包签名" },
        { label: "返还 BOUNTY 本金", detail: "质押数量减少" },
        { label: "等待区块确认", detail: "记录 Unstaked 事件" },
      ], () => demo().unstake(address, amount), "已解除质押");
    }
    return liveAction("解除质押", "Staking", [
      { label: "调用 Staking.unstake", detail: "请在 MetaMask 中确认" },
      { label: "等待交易确认", detail: "返还 BOUNTY 本金" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      ctrl.setStep(1);
      return unstakeOnChain(amount);
    });
  },

  async claimRewards() {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("领取质押收益", "Staking", [
        { label: "调用 Staking.claim", detail: "领取累计收益" },
        { label: "等待区块确认", detail: "BOUNTY 转入余额" },
      ], () => demo().claimRewards(address), "质押收益已到账");
    }
    return liveAction("领取质押收益", "Staking", [
      { label: "调用 Staking.claim", detail: "请在 MetaMask 中确认" },
      { label: "等待交易确认", detail: "BOUNTY 转入余额" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const res = await claimRewardsOnChain();
      ctrl.setStep(1);
      return res;
    });
  },

  // ---------- DAO ----------
  async delegate(delegatee: string) {
    const address = requireAddress();
    if (!/^0x[0-9a-fA-F]{40}$/.test(delegatee)) throw new Error("委托地址格式不正确");
    if (app().mode === "demo") {
      return demoAction("委托投票权", "BountyToken.delegate", [
        { label: "调用 BountyToken.delegate", detail: "委托给 " + delegatee.slice(0, 10) + "…" },
        { label: "等待区块确认", detail: "票权从下一区块快照生效" },
      ], () => demo().delegateVotes(address, delegatee), "投票权已委托");
    }
    return liveAction("委托投票权", "BountyToken.delegate", [
      { label: "调用 BountyToken.delegate", detail: "请在 MetaMask 中确认" },
      { label: "等待交易确认", detail: "票权从下一区块快照生效" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const res = await delegateOnChain(delegatee);
      ctrl.setStep(1);
      return res;
    });
  },

  async vote(proposalId: string, support: VoteSupport) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("提案投票", "提案 #" + proposalId, [
        { label: "读取快照票权", detail: "来自 BountyToken / ERC20Votes" },
        { label: "调用 BountyGovernor.castVote", detail: "support = " + support },
        { label: "等待区块确认", detail: "更新支持 / 反对 / 弃权票数" },
      ], () => demo().voteOnProposal(proposalId, address, support), "投票已记录");
    }
    return liveAction("提案投票", "提案 #" + proposalId, [
      { label: "调用 BountyGovernor.castVote", detail: "请在 MetaMask 中确认" },
      { label: "等待交易确认", detail: "更新提案票数" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const res = await castVoteOnChain(proposalId, support);
      ctrl.setStep(1);
      return res;
    });
  },

  async executeProposal(proposal: Proposal) {
    const address = requireAddress();
    if (app().mode === "demo") {
      const res = await demoAction("执行提案", "提案 #" + proposal.id, [
        { label: "调用 BountyGovernor.execute", detail: "沿用原始 targets / calldatas" },
        { label: "调用 BountyEscrow.resolveDispute", detail: "按仲裁比例划转赏金" },
        { label: "等待区块确认", detail: "任务进入已仲裁结算状态" },
      ], () => demo().executeProposal(proposal.id, address), "仲裁结果已执行，任务已结算");
      return res;
    }
    return liveAction("执行提案", "提案 #" + proposal.id, [
      { label: "调用 BountyGovernor.execute", detail: "请在 MetaMask 中确认" },
      { label: "等待交易确认", detail: "后端同步 DisputeResolved 事件" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const res = await executeProposalOnChain(
        proposal.targets,
        proposal.values.map((v) => BigInt(v || "0")),
        proposal.calldatas,
        proposal.descriptionHash
      );
      ctrl.setStep(1);
      return res;
    });
  },

  async createProposal(input: ProposalInput) {
    const address = requireAddress();
    if (app().mode === "demo") {
      return demoAction("发起提案", "BountyGovernor.propose", [
        { label: "校验提案门槛与参数", detail: "需要至少 100 BOUNTY 已委托票权" },
        { label: "调用 Governor.propose", detail: input.kind === "dispute" ? "proposeDisputeResolution" : "propose" },
        { label: "等待区块确认", detail: "提案进入投票阶段" },
      ], () => demo().createProposal(address, input), "提案已创建");
    }
    return liveAction("发起提案", "BountyGovernor.propose", [
      { label: "调用 BountyGovernor.propose", detail: "请在 MetaMask 中确认" },
      { label: "等待交易确认", detail: "提案进入投票阶段" },
    ], async (ctrl) => {
      ctrl.setStep(0);
      const res =
        input.kind === "dispute" && input.taskId
          ? await proposeDisputeOnChain(input.taskId, input.workerBps || 6000, input.description)
          : await proposeDisputeOnChain(0, 0, input.description);
      ctrl.setStep(1);
      return { txHash: res.txHash, blockNumber: res.blockNumber, proposalId: res.proposalId };
    });
  },

  // ---------- 资料 ----------
  async updateProfile(patch: {
    nickname?: string;
    bio?: string;
    avatarDataUrl?: string;
    avatarFile?: File;
    removeAvatar?: boolean;
  }) {
    const address = requireAddress();
    if (app().mode === "demo") {
      const profile = demo().updateProfile(address, patch);
      toast().success("资料已更新", "昵称、头像与简介已保存");
      return clone(profile);
    }
    const payload: { nickname?: string; bio?: string; avatarFileId?: string | null } = {
      nickname: patch.nickname,
      bio: patch.bio,
    };
    if (patch.avatarFile) {
      const uploaded = await api.uploadFile(patch.avatarFile);
      payload.avatarFileId = String(uploaded.id);
    } else if (patch.removeAvatar) {
      payload.avatarFileId = null;
    }
    await api.patchProfile(payload);
    toast().success("资料已更新", "后端资料已保存");
    return { address, nickname: patch.nickname || "", bio: patch.bio || "", joinedAt: new Date().toISOString() } as UserProfile;
  },
};

function file_persona(address: string | null) {
  if (!address) return null;
  return demo().personaByAddress(address);
}

function mapLivePool(pool: api.AmmPoolResult) {
  const token0 = (pool.token0 || "").toLowerCase();
  const usdcIsToken0 = token0 === CONTRACTS.MockUSDC.toLowerCase();
  return {
    reserveBounty: toStr(usdcIsToken0 ? pool.reserve1 : pool.reserve0, "0"),
    reserveMusdc: toStr(usdcIsToken0 ? pool.reserve0 : pool.reserve1, "0"),
    lpTotalSupply: toStr(pool.totalSupply, "0"),
    volume24hMusdc: "0",
    priceHistory: [] as { t: number; price: number }[],
  };
}

function chainEventTime(raw: Record<string, any>): string {
  const blockTime = Number(raw.blockTime);
  if (Number.isFinite(blockTime) && blockTime > 0) return new Date(blockTime * 1000).toISOString();
  return toStr(raw.time || raw.createdAt, new Date().toISOString());
}

function mapAmmHistory(items: Record<string, any>[], poolToken0?: string) {
  const swaps: SwapRecord[] = [];
  const liquidityOps: LiquidityRecord[] = [];
  const defaultToken0 =
    [CONTRACTS.BountyToken, CONTRACTS.MockUSDC].sort((a, b) =>
      a.toLowerCase().localeCompare(b.toLowerCase())
    )[0] || CONTRACTS.BountyToken;
  const usdcIsToken0 =
    (poolToken0 || defaultToken0).toLowerCase() === CONTRACTS.MockUSDC.toLowerCase();
  for (const raw of items) {
    const data = raw.data && typeof raw.data === "object" ? raw.data : {};
    const event = toStr(raw.event);
    const wallet = toStr(data.recipient ?? data.user ?? raw.recipient ?? raw.actor);
    const time = chainEventTime(raw);
    if (event === "Swap") {
      const tokenInAddress = toStr(data.tokenIn).toLowerCase();
      const tokenIn =
        tokenInAddress === CONTRACTS.MockUSDC.toLowerCase()
          ? "mUSDC"
          : tokenInAddress === CONTRACTS.BountyToken.toLowerCase()
            ? "BOUNTY"
            : null;
      if (!tokenIn) continue;
      swaps.push({
        id: toStr(raw.id),
        wallet,
        tokenIn,
        tokenOut: tokenIn === "mUSDC" ? "BOUNTY" : "mUSDC",
        amountIn: toStr(data.amountIn, "0"),
        amountOut: toStr(data.amountOut, "0"),
        minOut: "0",
        slippageBps: 0,
        priceImpactBps: 0,
        live: true,
        txHash: toStr(raw.txHash),
        time,
      });
      continue;
    }
    if (event !== "Mint" && event !== "Burn") continue;
    const amount0 = toStr(data.amount0, "0");
    const amount1 = toStr(data.amount1, "0");
    liquidityOps.push({
      id: toStr(raw.id),
      wallet,
      kind: event === "Mint" ? "add" : "remove",
      amountBounty: usdcIsToken0 ? amount1 : amount0,
      amountMusdc: usdcIsToken0 ? amount0 : amount1,
      lpAmount: toStr(data.liquidity, "0"),
      txHash: toStr(raw.txHash),
      time,
    });
  }
  return { swaps, liquidityOps };
}

function normalizeActivity(raw: Record<string, any>): ActivityPoint {
  return {
    date: toStr(raw.date),
    createdTasks: toNum(raw.createdTasks),
    completedTasks: toNum(raw.completedTasks),
    swapCount: toNum(raw.swapCount),
    stakingOperations: toNum(raw.stakingOperations),
    proposalCount: toNum(raw.proposalCount),
    voteCount: toNum(raw.voteCount),
    workerPaidAmount: toStr(raw.workerPaidAmount, "0"),
  };
}

function eventTitle(event: string): string {
  const map: Record<string, string> = {
    TaskCreated: "任务已创建并托管赏金",
    TaskClaimed: "开发者领取任务",
    WorkSubmitted: "成果已提交",
    TaskCompleted: "验收通过，赏金已支付",
    TaskCancelled: "任务已取消，赏金已退还",
    TaskExpired: "触发过期退款",
    DisputeOpened: "争议已开启，赏金冻结",
    DisputeResolved: "DAO 仲裁结算完成",
    VoteCast: "DAO 投票已记录",
    ProposalCreated: "DAO 提案已创建",
  };
  return map[event] || event;
}

function describeEvent(e: ChainEvent): string {
  if (e.event === "DisputeResolved") {
    return "任务 #" + (e.chainTaskId ?? "?") + " 已按仲裁比例完成结算";
  }
  if (e.event === "VoteCast") {
    return "提案 #" + (e.proposalId ?? "?") + " 投票已记录";
  }
  return e.data && typeof e.data === "object" && "detail" in e.data ? String(e.data.detail) : "区块 #" + e.blockNumber;
}
