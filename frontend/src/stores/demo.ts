import { defineStore } from "pinia";
import { DEPLOYMENT_BLOCK } from "@/config/network";
import { ADDR, createSeedState, DEMO_PERSONAS, DEMO_STATE_VERSION, h, sh, type DemoState } from "@/data/seed";
import type {
  DisputeInput,
  Dispute,
  LiquidityRecord,
  PoolState,
  Proposal,
  ProposalInput,
  StakingHistoryItem,
  Submission,
  SubmissionInput,
  SwapRecord,
  Task,
  TaskDraftInput,
  TaskEvent,
  TransactionRecord,
  UserProfile,
  VoteSupport,
} from "@/types";
import { getAmountOut, humanPrice, minAfterSlippage, priceImpactBps } from "@/utils/amm";
import { bytes32FromText, nowSec, randomHex32, uid } from "@/utils/format";
import {
  canApproveWork,
  canCancelTask,
  canClaimAfterReview,
  canClaimTask,
  canOpenDispute,
  canRefundExpired,
  canSubmitWork,
} from "@/utils/task";

const STORAGE_KEY = "bounty-dao-demo-state";
const MAX_AGE_MS = 24 * 3600 * 1000;
const BLOCK = DEPLOYMENT_BLOCK;

function loadState(): DemoState {
  const seed = createSeedState();
  if (typeof localStorage === "undefined") return seed;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed;
    const parsed = JSON.parse(raw) as DemoState;
    if (!parsed || parsed.version !== DEMO_STATE_VERSION) return seed;
    if (!parsed.savedAt || Date.now() - parsed.savedAt > MAX_AGE_MS) return seed;
    return {
      ...seed,
      ...parsed,
      pool: { ...seed.pool, ...parsed.pool },
      stakingPool: { ...seed.stakingPool, ...parsed.stakingPool },
    };
  } catch {
    return seed;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

export interface TxOutcome {
  txHash: string;
  blockNumber: number;
  proposalId?: string;
  taskId?: string;
  record?: SwapRecord | LiquidityRecord | Proposal;
}

function nextDemoId(items: { id: string }[], floor = 0): string {
  return String(items.reduce((max, item) => Math.max(max, Number(item.id) || 0), floor) + 1);
}

export const useDemoStore = defineStore("demo", {
  state: (): DemoState => loadState(),
  getters: {
    publishedTasks(state): Task[] {
      return state.tasks
        .filter((t) => t.recordStatus === "PUBLISHED")
        .sort((a, b) => Number(b.id) - Number(a.id));
    },
    personaByAddress: (state) => (address: string | null) => {
      if (!address) return null;
      return DEMO_PERSONAS.find((p) => p.address.toLowerCase() === address.toLowerCase()) || null;
    },
    profileOf: (state) => (address: string | null): UserProfile => {
      if (address && state.profiles[address]) return state.profiles[address];
      return {
        address: address || "",
        nickname: address ? "未命名用户" : "未连接钱包",
        bio: "",
        joinedAt: nowIso(),
      };
    },
    balanceOf: (state) => (address: string | null) => {
      if (!address) return { musdc: "0", bounty: "0", lp: "0", native: "0", weth: "0" };
      return state.balances[address] || { musdc: "0", bounty: "0", lp: "0", native: "0", weth: "0" };
    },
    stakingOf: (state) => (address: string | null) => {
      if (!address) return { staked: "0", earned: "0", duration: 0 };
      return state.staking[address] || { staked: "0", earned: "0", duration: 0 };
    },
    votingPowerOf: (state) => (address: string | null): string => {
      if (!address) return "0";
      const delegate = state.delegates[address] || address;
      if (delegate.toLowerCase() !== address.toLowerCase()) return "0";
      const bal = BigInt(state.balances[address]?.bounty || "0");
      const staked = BigInt(state.staking[address]?.staked || "0");
      return (bal + staked).toString();
    },
  },
  actions: {
    persist() {
      if (typeof localStorage === "undefined") return;
      try {
        this.$state.savedAt = Date.now();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.$state));
      } catch {
        /* storage full or unavailable */
      }
    },
    resetDemo() {
      this.$patch(createSeedState());
      this.persist();
    },
    nextBlock(): number {
      const blocks: number[] = [BLOCK];
      for (const t of this.tasks) for (const e of t.events) blocks.push(e.blockNumber);
      for (const t of this.transactions) if (t.blockNumber) blocks.push(t.blockNumber);
      return blocks.reduce((max, n) => Math.max(max, n), BLOCK) + 1;
    },
    taskById(id: string): Task | undefined {
      return this.tasks.find((t) => t.id === id);
    },
    taskByChainId(chainTaskId: number): Task | undefined {
      return this.tasks.find((t) => t.chainTaskId === chainTaskId);
    },
    proposalById(id: string): Proposal | undefined {
      return this.proposals.find((p) => p.id === id);
    },
    recordTx(wallet: string, action: TransactionRecord["action"], title: string, txHash: string, blockNumber: number, detail?: string) {
      this.transactions.unshift({
        id: uid("tx"),
        wallet,
        action,
        title,
        status: "CONFIRMED",
        txHash,
        blockNumber,
        time: nowIso(),
        detail,
      });
    },
    appendEvent(task: Task, event: TaskEvent) {
      task.events.push(event);
      task.lastSyncedBlock = Math.max(task.lastSyncedBlock || 0, event.blockNumber);
      task.updatedAt = event.time;
    },
    ensureBalance(address: string) {
      if (!this.balances[address]) {
        this.balances[address] = { musdc: "0", bounty: "0", lp: "0", native: "0", weth: "0" };
      }
      return this.balances[address];
    },

    claimTask(taskId: string, actor: string): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("任务不存在");
      const check = canClaimTask(task, actor, nowSec());
      if (!check.allowed) throw new Error(check.reason);
      const block = this.nextBlock();
      const txHash = randomHex32();
      task.chainStatus = "Claimed";
      task.worker = actor;
      task.version += 1;
      this.appendEvent(task, {
        id: uid("ev"),
        event: "TaskClaimed",
        title: "开发者领取任务",
        detail: "任务进入进行中状态，等待提交成果",
        txHash,
        blockNumber: block,
        time: nowIso(),
        actor,
      });
      this.recordTx(actor, "CLAIM", "领取任务 #" + task.id, txHash, block, task.title);
      this.persist();
      return { txHash, blockNumber: block, taskId: task.id };
    },

    submitWork(taskId: string, actor: string, input: SubmissionInput): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("任务不存在");
      const check = canSubmitWork(task, actor, nowSec());
      if (!check.allowed) throw new Error(check.reason);
      if (!input.description.trim()) throw new Error("请填写成果说明");
      const block = this.nextBlock();
      const txHash = randomHex32();
      const created = nowIso();
      const resultHash = sh(
        "result|" + task.id + "|" + actor + "|" + input.description + "|" + (input.repositoryUrl || "") + "|" + input.fileNames.join(",") + "|" + created
      );
      const submission: Submission = {
        id: uid("sub"),
        taskId: task.id,
        author: actor,
        description: input.description.trim(),
        repositoryUrl: input.repositoryUrl?.trim() || undefined,
        fileNames: input.fileNames,
        resultHash,
        confirmationStatus: "CONFIRMED",
        txHash,
        createdAt: created,
      };
      task.submissions.unshift(submission);
      task.chainStatus = "Submitted";
      task.reviewEndsAt = nowSec() + 3 * 86400;
      task.version += 1;
      this.appendEvent(task, {
        id: uid("ev"),
        event: "WorkSubmitted",
        title: "成果已提交",
        detail: "成果摘要已写入合约，进入 3 天审核期",
        txHash,
        blockNumber: block,
        time: created,
        actor,
      });
      this.recordTx(actor, "SUBMIT", "提交任务 #" + task.id + " 成果", txHash, block, "成果快照 " + submission.id);
      this.persist();
      return { txHash, blockNumber: block, taskId: task.id };
    },

    approveWork(taskId: string, actor: string): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("任务不存在");
      const check = canApproveWork(task, actor);
      if (!check.allowed) throw new Error(check.reason);
      const block = this.nextBlock();
      const txHash = randomHex32();
      task.chainStatus = "Completed";
      task.version += 1;
      if (task.worker) {
        const bal = this.ensureBalance(task.worker);
        bal.musdc = (BigInt(bal.musdc) + BigInt(task.bountyAmount)).toString();
      }
      this.appendEvent(task, {
        id: uid("ev"),
        event: "TaskCompleted",
        title: "验收通过，赏金已支付",
        detail: task.bountyAmount + " 最小单位 mUSDC 已支付给开发者",
        txHash,
        blockNumber: block,
        time: nowIso(),
        actor,
      });
      this.recordTx(actor, "APPROVE", "验收任务 #" + task.id, txHash, block, task.title);
      this.persist();
      return { txHash, blockNumber: block, taskId: task.id };
    },

    claimAfterReview(taskId: string, actor: string): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("任务不存在");
      const check = canClaimAfterReview(task, actor, nowSec());
      if (!check.allowed) throw new Error(check.reason);
      const block = this.nextBlock();
      const txHash = randomHex32();
      task.chainStatus = "Completed";
      task.version += 1;
      const bal = this.ensureBalance(actor);
      bal.musdc = (BigInt(bal.musdc) + BigInt(task.bountyAmount)).toString();
      this.appendEvent(task, {
        id: uid("ev"),
        event: "TaskCompleted",
        title: "审核期届满，领取到期赏金",
        detail: "领取者领取全部托管赏金",
        txHash,
        blockNumber: block,
        time: nowIso(),
        actor,
      });
      this.recordTx(actor, "CLAIM_AFTER_REVIEW", "领取任务 #" + task.id + " 到期赏金", txHash, block, task.title);
      this.persist();
      return { txHash, blockNumber: block, taskId: task.id };
    },

    cancelTask(taskId: string, actor: string): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("任务不存在");
      const check = canCancelTask(task, actor);
      if (!check.allowed) throw new Error(check.reason);
      const block = this.nextBlock();
      const txHash = randomHex32();
      task.chainStatus = "Cancelled";
      task.version += 1;
      const bal = this.ensureBalance(task.publisher);
      bal.musdc = (BigInt(bal.musdc) + BigInt(task.bountyAmount)).toString();
      this.appendEvent(task, {
        id: uid("ev"),
        event: "TaskCancelled",
        title: "任务已取消，赏金已退还",
        detail: "托管赏金已退回发布者",
        txHash,
        blockNumber: block,
        time: nowIso(),
        actor,
      });
      this.recordTx(actor, "CANCEL", "取消任务 #" + task.id, txHash, block, task.title);
      this.persist();
      return { txHash, blockNumber: block, taskId: task.id };
    },

    refundExpired(taskId: string, actor: string): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("任务不存在");
      const check = canRefundExpired(task, nowSec());
      if (!check.allowed) throw new Error(check.reason);
      const block = this.nextBlock();
      const txHash = randomHex32();
      task.chainStatus = "Expired";
      task.version += 1;
      const bal = this.ensureBalance(task.publisher);
      bal.musdc = (BigInt(bal.musdc) + BigInt(task.bountyAmount)).toString();
      this.appendEvent(task, {
        id: uid("ev"),
        event: "TaskExpired",
        title: "触发过期退款",
        detail: "超过截止时间，托管赏金已退回发布者",
        txHash,
        blockNumber: block,
        time: nowIso(),
        actor,
      });
      this.recordTx(actor, "REFUND_EXPIRED", "触发任务 #" + task.id + " 过期退款", txHash, block, task.title);
      this.persist();
      return { txHash, blockNumber: block, taskId: task.id };
    },

    openDispute(taskId: string, actor: string, input: DisputeInput): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("任务不存在");
      const check = canOpenDispute(task, actor, nowSec());
      if (!check.allowed) throw new Error(check.reason);
      if (!input.reason.trim()) throw new Error("请填写争议原因");
      const block = this.nextBlock();
      const txHash = randomHex32();
      const created = nowIso();
      const dispute: Dispute = {
        id: uid("dispute"),
        taskId: task.id,
        author: actor,
        reason: input.reason.trim(),
        fileNames: input.fileNames,
        evidenceHash: sh("evidence|" + task.id + "|" + actor + "|" + input.reason + "|" + input.fileNames.join(",") + "|" + created),
        confirmationStatus: "CONFIRMED",
        txHash,
        createdAt: created,
      };
      task.disputes.unshift(dispute);
      task.chainStatus = "Disputed";
      task.version += 1;
      this.appendEvent(task, {
        id: uid("ev"),
        event: "DisputeOpened",
        title: "争议已开启，赏金冻结",
        detail: "证据摘要已写入合约，等待 DAO 仲裁",
        txHash,
        blockNumber: block,
        time: created,
        actor,
      });
      this.recordTx(actor, "OPEN_DISPUTE", "任务 #" + task.id + " 发起争议", txHash, block, task.title);

      const proposalId = this.createDisputeProposalInternal(task, actor, 6000, block + 12, created);
      this.persist();
      return { txHash, blockNumber: block, proposalId, taskId: task.id };
    },

    createDisputeProposalInternal(task: Task, proposer: string, workerBps: number, snapshotBlock: number, createdAt: string): string {
      const id = nextDemoId(this.proposals, 100);
      if (task.chainTaskId == null) throw new Error("任务尚未发布到链上，不能创建仲裁提案");
      const chainTaskId = task.chainTaskId;
      const quorum = (BigInt("100000") * 10n ** 18n * 4n / 100n).toString();
      const proposal: Proposal = {
        id,
        title: "争议仲裁：" + task.title,
        description:
          (task.disputes[0]?.reason || "任务成果存在争议。") +
          " 请 BOUNTY 持有者投票决定赏金分配比例（默认 " +
          workerBps / 100 +
          "% 支付给开发者）。",
        proposer,
        state: "Active",
        createdAt,
        snapshotBlock,
        deadlineBlock: snapshotBlock + 300,
        forVotes: "0",
        againstVotes: "0",
        abstainVotes: "0",
        quorum,
        targets: ["0x82Db6a88ccC5AA61Bb8fC2C17954cd23b4226c7e"],
        values: ["0"],
        calldatas: ["0x"],
        descriptionHash: bytes32FromText("proposal-" + id + "-" + createdAt),
        dispute: { taskId: chainTaskId, workerBps },
        votes: [],
      };
      this.proposals.unshift(proposal);
      return id;
    },

    createProposal(actor: string, input: ProposalInput): TxOutcome {
      const title = input.title.trim();
      const description = input.description.trim();
      if (!title) throw new Error("请填写提案标题");
      if (!description) throw new Error("请填写提案说明");
      const block = this.nextBlock();
      const txHash = randomHex32();
      const proposalId = nextDemoId(this.proposals, 100);
      if (input.kind === "dispute") {
        const task = input.taskId != null ? this.taskByChainId(input.taskId) : undefined;
        if (!task) throw new Error("请选择存在争议的任务");
        if (task.chainTaskId == null) throw new Error("该任务尚未发布到链上，不能发起仲裁提案");
        if (task.chainStatus !== "Disputed") throw new Error("只有争议中的任务可以发起仲裁提案");
        const existing = this.proposals.find(
          (p) =>
            p.dispute?.taskId === task.chainTaskId &&
            (p.state === "Pending" || p.state === "Active" || p.state === "Succeeded")
        );
        if (existing) throw new Error("该任务已有进行中的仲裁提案 #" + existing.id);
        const workerBps = Math.max(0, Math.min(10000, Math.round(Number(input.workerBps ?? 6000))));
        const quorum = (BigInt("100000") * 10n ** 18n * 4n / 100n).toString();
        this.proposals.unshift({
          id: proposalId,
          title,
          description,
          proposer: actor,
          state: "Active",
          createdAt: nowIso(),
          snapshotBlock: block + 12,
          deadlineBlock: block + 312,
          forVotes: "0",
          againstVotes: "0",
          abstainVotes: "0",
          quorum,
          targets: ["0x82Db6a88ccC5AA61Bb8fC2C17954cd23b4226c7e"],
          values: ["0"],
          calldatas: ["0x"],
          descriptionHash: bytes32FromText(title + description + nowIso()),
          dispute: { taskId: task.chainTaskId, workerBps },
          votes: [],
        });
      } else {
        const quorum = (BigInt("100000") * 10n ** 18n * 4n / 100n).toString();
        this.proposals.unshift({
          id: proposalId,
          title,
          description,
          proposer: actor,
          state: "Active",
          createdAt: nowIso(),
          snapshotBlock: block + 12,
          deadlineBlock: block + 312,
          forVotes: "0",
          againstVotes: "0",
          abstainVotes: "0",
          quorum,
          targets: ["0xa8E29D268fC5573141ef3aFB337Dc5dFFB394f14"],
          values: ["0"],
          calldatas: ["0x"],
          descriptionHash: bytes32FromText(title + description + nowIso()),
          dispute: null,
          votes: [],
        });
      }
      this.recordTx(actor, "PROPOSE", "发起提案 #" + proposalId, txHash, block, title);
      this.persist();
      return { txHash, blockNumber: block, proposalId };
    },

    voteOnProposal(proposalId: string, actor: string, support: VoteSupport): TxOutcome {
      const proposal = this.proposalById(proposalId);
      if (!proposal) throw new Error("提案不存在");
      if (proposal.state !== "Active") throw new Error("该提案当前不可投票");
      if (proposal.votes.some((v) => v.voter.toLowerCase() === actor.toLowerCase())) {
        throw new Error("你已经为该提案投过票");
      }
      const weight = this.votingPowerOf(actor);
      if (BigInt(weight) <= 0n) throw new Error("当前地址没有可用投票权，请先委托给自己或持有 BOUNTY");
      const block = this.nextBlock();
      const txHash = randomHex32();
      if (support === "for") proposal.forVotes = (BigInt(proposal.forVotes) + BigInt(weight)).toString();
      else if (support === "against") proposal.againstVotes = (BigInt(proposal.againstVotes) + BigInt(weight)).toString();
      else proposal.abstainVotes = (BigInt(proposal.abstainVotes) + BigInt(weight)).toString();
      proposal.votes.unshift({ voter: actor, support, weight, txHash, time: nowIso() });
      this.recordTx(actor, "VOTE", "提案 #" + proposalId + " 投票", txHash, block, support);
      this.persist();
      return { txHash, blockNumber: block, proposalId };
    },

    executeProposal(proposalId: string, actor: string): TxOutcome {
      const proposal = this.proposalById(proposalId);
      if (!proposal) throw new Error("提案不存在");
      if (proposal.state !== "Succeeded") throw new Error("只有已通过的提案可以执行");
      const block = this.nextBlock();
      const txHash = randomHex32();
      proposal.state = "Executed";
      let resolvedTaskId: string | undefined;
      if (proposal.dispute) {
        const task = this.taskByChainId(proposal.dispute.taskId);
        if (task) {
          if (task.chainStatus !== "Disputed") throw new Error("关联任务当前不处于争议状态");
          const bountyAmount = BigInt(task.bountyAmount);
          const workerAmount = (bountyAmount * BigInt(proposal.dispute.workerBps)) / 10000n;
          const refund = bountyAmount - workerAmount;
          if (task.worker) {
            const wb = this.ensureBalance(task.worker);
            wb.musdc = (BigInt(wb.musdc) + workerAmount).toString();
          }
          const pb = this.ensureBalance(task.publisher);
          pb.musdc = (BigInt(pb.musdc) + refund).toString();
          task.chainStatus = "Resolved";
          task.version += 1;
          resolvedTaskId = task.id;
          this.appendEvent(task, {
            id: uid("ev"),
            event: "DisputeResolved",
            title: "DAO 仲裁结算完成",
            detail:
              "开发者获得 " +
              workerAmount.toString() +
              " 最小单位 mUSDC，发布者退回 " +
              refund.toString() +
              " 最小单位 mUSDC",
            txHash,
            blockNumber: block,
            time: nowIso(),
            actor,
          });
        }
      }
      this.recordTx(actor, "EXECUTE", "执行提案 #" + proposalId, txHash, block, proposal.title);
      this.persist();
      return { txHash, blockNumber: block, proposalId, taskId: resolvedTaskId };
    },

    delegateVotes(actor: string, delegatee: string): TxOutcome {
      if (!/^0x[0-9a-fA-F]{40}$/.test(delegatee)) throw new Error("委托地址格式不正确");
      const block = this.nextBlock();
      const txHash = randomHex32();
      this.delegates[actor] = delegatee;
      this.recordTx(actor, "DELEGATE", "委托投票权", txHash, block, delegatee);
      this.persist();
      return { txHash, blockNumber: block };
    },

    swap(actor: string, tokenIn: "mUSDC" | "BOUNTY", amountIn: bigint, slippageBps: number): TxOutcome {
      if (amountIn <= 0n) throw new Error("请输入兑换数量");
      const bal = this.ensureBalance(actor);
      const inBal = BigInt(tokenIn === "mUSDC" ? bal.musdc : bal.bounty);
      if (inBal < amountIn) throw new Error("余额不足");
      const reserveIn = BigInt(tokenIn === "mUSDC" ? this.pool.reserveMusdc : this.pool.reserveBounty);
      const reserveOut = BigInt(tokenIn === "mUSDC" ? this.pool.reserveBounty : this.pool.reserveMusdc);
      const amountOut = getAmountOut(amountIn, reserveIn, reserveOut);
      if (amountOut <= 0n) throw new Error("兑换数量过小");
      const minOut = minAfterSlippage(amountOut, slippageBps);
      const impact = priceImpactBps(amountIn, reserveIn, reserveOut, amountOut);
      const block = this.nextBlock();
      const txHash = randomHex32();

      if (tokenIn === "mUSDC") {
        bal.musdc = (BigInt(bal.musdc) - amountIn).toString();
        bal.bounty = (BigInt(bal.bounty) + amountOut).toString();
        this.pool.reserveMusdc = (BigInt(this.pool.reserveMusdc) + amountIn).toString();
        this.pool.reserveBounty = (BigInt(this.pool.reserveBounty) - amountOut).toString();
        this.pool.volume24hMusdc = (BigInt(this.pool.volume24hMusdc) + amountIn).toString();
      } else {
        bal.bounty = (BigInt(bal.bounty) - amountIn).toString();
        bal.musdc = (BigInt(bal.musdc) + amountOut).toString();
        this.pool.reserveBounty = (BigInt(this.pool.reserveBounty) + amountIn).toString();
        this.pool.reserveMusdc = (BigInt(this.pool.reserveMusdc) - amountOut).toString();
        this.pool.volume24hMusdc = (BigInt(this.pool.volume24hMusdc) + amountOut).toString();
      }

      const price = humanPrice(BigInt(this.pool.reserveMusdc), 6, BigInt(this.pool.reserveBounty), 18);
      this.pool.priceHistory.push({ t: Date.now(), price: Math.round(price * 10000) / 10000 });
      if (this.pool.priceHistory.length > 40) this.pool.priceHistory.splice(0, this.pool.priceHistory.length - 40);

      const record: SwapRecord = {
        id: uid("swap"),
        wallet: actor,
        tokenIn,
        tokenOut: tokenIn === "mUSDC" ? "BOUNTY" : "mUSDC",
        amountIn: amountIn.toString(),
        amountOut: amountOut.toString(),
        minOut: minOut.toString(),
        slippageBps,
        priceImpactBps: impact,
        txHash,
        time: nowIso(),
      };
      this.swaps.unshift(record);
      this.recordTx(actor, "SWAP", tokenIn === "mUSDC" ? "mUSDC → BOUNTY 兑换" : "BOUNTY → mUSDC 兑换", txHash, block);
      this.persist();
      return { txHash, blockNumber: block, record };
    },

    wrapEth(actor: string, amount: bigint): TxOutcome {
      if (amount <= 0n) throw new Error("请输入包装数量");
      const bal = this.ensureBalance(actor);
      if (BigInt(bal.native) < amount) throw new Error("ETH 余额不足");
      const block = this.nextBlock();
      const txHash = randomHex32();
      bal.native = (BigInt(bal.native) - amount).toString();
      bal.weth = (BigInt(bal.weth || "0") + amount).toString();
      this.recordTx(actor, "WRAP", "包装 ETH → WETH", txHash, block, "1:1 包装");
      this.persist();
      return { txHash, blockNumber: block };
    },

    unwrapEth(actor: string, amount: bigint): TxOutcome {
      if (amount <= 0n) throw new Error("请输入赎回数量");
      const bal = this.ensureBalance(actor);
      if (BigInt(bal.weth || "0") < amount) throw new Error("WETH 余额不足");
      const block = this.nextBlock();
      const txHash = randomHex32();
      bal.weth = (BigInt(bal.weth || "0") - amount).toString();
      bal.native = (BigInt(bal.native) + amount).toString();
      this.recordTx(actor, "UNWRAP", "赎回 WETH → ETH", txHash, block, "1:1 赎回");
      this.persist();
      return { txHash, blockNumber: block };
    },

    addLiquidity(actor: string, amountMusdc: bigint, amountBounty: bigint): TxOutcome {
      if (amountMusdc <= 0n || amountBounty <= 0n) throw new Error("两种代币都需要大于 0");
      const bal = this.ensureBalance(actor);
      if (BigInt(bal.musdc) < amountMusdc || BigInt(bal.bounty) < amountBounty) throw new Error("余额不足");
      const rMusdc = BigInt(this.pool.reserveMusdc);
      const rBounty = BigInt(this.pool.reserveBounty);
      const supply = BigInt(this.pool.lpTotalSupply);
      const byMusdc = (amountMusdc * supply) / rMusdc;
      const byBounty = (amountBounty * supply) / rBounty;
      const minted = byMusdc < byBounty ? byMusdc : byBounty;
      if (minted <= 0n) throw new Error("流动性数量过小");
      const block = this.nextBlock();
      const txHash = randomHex32();
      bal.musdc = (BigInt(bal.musdc) - amountMusdc).toString();
      bal.bounty = (BigInt(bal.bounty) - amountBounty).toString();
      bal.lp = (BigInt(bal.lp) + minted).toString();
      this.pool.reserveMusdc = (rMusdc + amountMusdc).toString();
      this.pool.reserveBounty = (rBounty + amountBounty).toString();
      this.pool.lpTotalSupply = (supply + minted).toString();
      const record: LiquidityRecord = {
        id: uid("liq"),
        wallet: actor,
        kind: "add",
        amountMusdc: amountMusdc.toString(),
        amountBounty: amountBounty.toString(),
        lpAmount: minted.toString(),
        txHash,
        time: nowIso(),
      };
      this.liquidityOps.unshift(record);
      this.recordTx(actor, "ADD_LIQUIDITY", "添加 BOUNTY / mUSDC 流动性", txHash, block);
      this.persist();
      return { txHash, blockNumber: block, record };
    },

    removeLiquidity(actor: string, lpAmount: bigint): TxOutcome {
      if (lpAmount <= 0n) throw new Error("请输入移除的 LP 数量");
      const bal = this.ensureBalance(actor);
      if (BigInt(bal.lp) < lpAmount) throw new Error("LP 余额不足");
      const supply = BigInt(this.pool.lpTotalSupply);
      const amountMusdc = (BigInt(this.pool.reserveMusdc) * lpAmount) / supply;
      const amountBounty = (BigInt(this.pool.reserveBounty) * lpAmount) / supply;
      if (amountMusdc <= 0n || amountBounty <= 0n) throw new Error("移除数量过小");
      const block = this.nextBlock();
      const txHash = randomHex32();
      bal.lp = (BigInt(bal.lp) - lpAmount).toString();
      bal.musdc = (BigInt(bal.musdc) + amountMusdc).toString();
      bal.bounty = (BigInt(bal.bounty) + amountBounty).toString();
      this.pool.reserveMusdc = (BigInt(this.pool.reserveMusdc) - amountMusdc).toString();
      this.pool.reserveBounty = (BigInt(this.pool.reserveBounty) - amountBounty).toString();
      this.pool.lpTotalSupply = (supply - lpAmount).toString();
      const record: LiquidityRecord = {
        id: uid("liq"),
        wallet: actor,
        kind: "remove",
        amountMusdc: amountMusdc.toString(),
        amountBounty: amountBounty.toString(),
        lpAmount: lpAmount.toString(),
        txHash,
        time: nowIso(),
      };
      this.liquidityOps.unshift(record);
      this.recordTx(actor, "REMOVE_LIQUIDITY", "移除 BOUNTY / mUSDC 流动性", txHash, block);
      this.persist();
      return { txHash, blockNumber: block, record };
    },

    stake(actor: string, amount: bigint): TxOutcome {
      if (amount <= 0n) throw new Error("请输入质押数量");
      const bal = this.ensureBalance(actor);
      if (BigInt(bal.bounty) < amount) throw new Error("BOUNTY 余额不足");
      const block = this.nextBlock();
      const txHash = randomHex32();
      const pos = this.stakingOf(actor);
      if (!this.staking[actor]) this.staking[actor] = { staked: "0", earned: "0", duration: 0 };
      const cur = this.staking[actor];
      cur.staked = (BigInt(pos.staked) + amount).toString();
      if (BigInt(pos.staked) === 0n) cur.duration = 0;
      bal.bounty = (BigInt(bal.bounty) - amount).toString();
      this.stakingPool.totalStaked = (BigInt(this.stakingPool.totalStaked) + amount).toString();
      this.stakingHistory.unshift({ id: uid("stk"), wallet: actor, kind: "stake", amount: amount.toString(), txHash, time: nowIso() });
      this.recordTx(actor, "STAKE", "质押 BOUNTY", txHash, block);
      this.persist();
      return { txHash, blockNumber: block };
    },

    unstake(actor: string, amount: bigint): TxOutcome {
      if (amount <= 0n) throw new Error("请输入解除质押数量");
      const pos = this.stakingOf(actor);
      if (BigInt(pos.staked) < amount) throw new Error("质押数量不足");
      if (!this.staking[actor]) this.staking[actor] = { staked: "0", earned: "0", duration: 0 };
      const cur = this.staking[actor];
      const block = this.nextBlock();
      const txHash = randomHex32();
      cur.staked = (BigInt(pos.staked) - amount).toString();
      if (BigInt(cur.staked) === 0n) cur.duration = 0;
      const bal = this.ensureBalance(actor);
      bal.bounty = (BigInt(bal.bounty) + amount).toString();
      this.stakingPool.totalStaked = (BigInt(this.stakingPool.totalStaked) - amount).toString();
      this.stakingHistory.unshift({ id: uid("stk"), wallet: actor, kind: "unstake", amount: amount.toString(), txHash, time: nowIso() });
      this.recordTx(actor, "UNSTAKE", "解除质押 BOUNTY", txHash, block);
      this.persist();
      return { txHash, blockNumber: block };
    },

    claimRewards(actor: string): TxOutcome {
      const pos = this.stakingOf(actor);
      const earned = BigInt(pos.earned);
      if (earned <= 0n) throw new Error("当前没有可领取收益");
      if (!this.staking[actor]) this.staking[actor] = { staked: "0", earned: "0", duration: 0 };
      const block = this.nextBlock();
      const txHash = randomHex32();
      const available = BigInt(this.stakingPool.availableRewards);
      const payout = earned > available ? available : earned;
      if (payout <= 0n) throw new Error("奖励池暂时没有可用奖励");
      this.staking[actor].earned = "0";
      const bal = this.ensureBalance(actor);
      bal.bounty = (BigInt(bal.bounty) + payout).toString();
      this.stakingPool.availableRewards = (available - payout).toString();
      this.stakingHistory.unshift({ id: uid("stk"), wallet: actor, kind: "claim", amount: payout.toString(), txHash, time: nowIso() });
      this.recordTx(actor, "CLAIM_REWARD", "领取质押收益", txHash, block);
      this.persist();
      return { txHash, blockNumber: block };
    },

    updateProfile(actor: string, patch: { nickname?: string; bio?: string; avatarDataUrl?: string }) {
      const current = this.profileOf(actor);
      const nickname = (patch.nickname ?? current.nickname).trim();
      if (nickname.length < 1 || nickname.length > 32) throw new Error("昵称长度需要在 1 至 32 个字符之间");
      const bio = (patch.bio ?? current.bio).trim();
      if (bio.length > 500) throw new Error("简介最多 500 个字符");
      this.profiles[actor] = {
        ...current,
        address: actor,
        nickname,
        bio,
        avatarDataUrl: patch.avatarDataUrl ?? current.avatarDataUrl,
      };
      this.persist();
      return this.profiles[actor];
    },

    saveDraft(actor: string, input: TaskDraftInput, existingId?: string): Task {
      if (!input.title.trim()) throw new Error("请填写任务标题");
      if (input.title.trim().length > 100) throw new Error("任务标题最多 100 个字");
      if (existingId) {
        const task = this.taskById(existingId);
        if (!task) throw new Error("草稿不存在");
        if (task.publisher.toLowerCase() !== actor.toLowerCase()) throw new Error("只能编辑自己发布的草稿");
        if (task.recordStatus !== "DRAFT") throw new Error("该任务已发布，无法修改草稿");
        task.title = input.title.trim();
        task.description = input.description.trim();
        task.category = input.category;
        task.bountyAmount = input.bountyAmount;
        task.deadline = input.deadline;
        task.acceptanceCriteria = input.acceptanceCriteria.trim();
        task.attachmentIds = input.attachmentIds;
        task.attachmentFiles = input.attachmentFiles;
        task.version += 1;
        task.updatedAt = nowIso();
        this.persist();
        return task;
      }
      const id = nextDemoId(this.tasks);
      const created = nowIso();
      const task: Task = {
        id,
        chainTaskId: null,
        metadataId: h("metadata:" + id + ":" + input.title + ":" + created),
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category,
        bountyAmount: input.bountyAmount,
        deadline: input.deadline,
        acceptanceCriteria: input.acceptanceCriteria.trim(),
        attachmentIds: input.attachmentIds,
        attachmentFiles: input.attachmentFiles,
        publisher: actor,
        worker: null,
        recordStatus: "DRAFT",
        chainStatus: null,
        syncStatus: "UNSYNCED",
        reviewEndsAt: null,
        version: 1,
        lastSyncedBlock: null,
        createdAt: created,
        updatedAt: created,
        submissions: [],
        disputes: [],
        events: [],
      };
      this.tasks.unshift(task);
      this.persist();
      return task;
    },

    publishTaskDraft(actor: string, taskId: string): TxOutcome {
      const task = this.taskById(taskId);
      if (!task) throw new Error("草稿不存在");
      if (task.publisher.toLowerCase() !== actor.toLowerCase()) throw new Error("只能发布自己创建的任务");
      if (task.recordStatus !== "DRAFT") throw new Error("任务已经发布");
      const bal = this.ensureBalance(actor);
      if (BigInt(bal.musdc) < BigInt(task.bountyAmount)) throw new Error("mUSDC 余额不足，无法托管赏金");
      const block = this.nextBlock();
      const txHash = randomHex32();
      const chainTaskId = this.tasks.reduce((max, t) => Math.max(max, t.chainTaskId || 0), 0) + 1;
      bal.musdc = (BigInt(bal.musdc) - BigInt(task.bountyAmount)).toString();
      task.chainTaskId = chainTaskId;
      task.recordStatus = "PUBLISHED";
      task.chainStatus = "Open";
      task.syncStatus = "CONFIRMED";
      task.lastSyncedBlock = block;
      task.version += 1;
      task.updatedAt = nowIso();
      this.appendEvent(task, {
        id: uid("ev"),
        event: "TaskCreated",
        title: "任务已创建并托管赏金",
        detail: "链上任务 ID #" + chainTaskId + "，赏金已进入 BountyEscrow",
        txHash,
        blockNumber: block,
        time: nowIso(),
        actor,
      });
      this.recordTx(actor, "CREATE", "发布任务 #" + task.id, txHash, block, task.title);
      this.persist();
      return { txHash, blockNumber: block, taskId: task.id };
    },
  },
});

export const demoAddresses = ADDR;
export const demoPersonas = DEMO_PERSONAS;
