import type { ProposalState, Task, TaskCategory, TaskStatus, VoteSupport } from "@/types";

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; tone: string; order: number; description: string }
> = {
  Open: { label: "待领取", tone: "lime", order: 1, description: "赏金已托管，等待开发者领取" },
  Claimed: { label: "进行中", tone: "info", order: 2, description: "开发者已领取，正在完成任务" },
  Submitted: { label: "待审核", tone: "warning", order: 3, description: "成果已提交，等待发布者验收" },
  Disputed: { label: "争议中", tone: "danger", order: 4, description: "赏金冻结，等待 DAO 仲裁" },
  Completed: { label: "已完成", tone: "success", order: 5, description: "验收通过，赏金已支付给开发者" },
  Cancelled: { label: "已取消", tone: "neutral", order: 6, description: "任务已取消，赏金已退还发布者" },
  Expired: { label: "已过期", tone: "neutral", order: 7, description: "超过截止时间，已触发过期退款" },
  Resolved: { label: "已仲裁结算", tone: "dark", order: 8, description: "DAO 仲裁完成，赏金按比例分配" },
};

export const CATEGORY_META: Record<TaskCategory, { label: string; tone: string }> = {
  DEVELOPMENT: { label: "开发", tone: "dark" },
  DESIGN: { label: "设计", tone: "info" },
  WRITING: { label: "写作", tone: "lime" },
  OTHER: { label: "其他", tone: "neutral" },
};

export const PROPOSAL_STATE_META: Record<
  ProposalState,
  { label: string; tone: string; description: string }
> = {
  Pending: { label: "待开始", tone: "neutral", description: "投票延迟期内，尚未开始投票" },
  Active: { label: "投票中", tone: "lime", description: "提案正在接受 BOUNTY 持有者投票" },
  Canceled: { label: "已取消", tone: "neutral", description: "提案已被提案人取消" },
  Defeated: { label: "未通过", tone: "danger", description: "反对票占优或未达到法定票数" },
  Succeeded: { label: "可执行", tone: "success", description: "提案已通过，等待执行" },
  Queued: { label: "排队中", tone: "info", description: "提案已进入时间锁队列" },
  Expired: { label: "已过期", tone: "neutral", description: "提案超过可执行期限" },
  Executed: { label: "已执行", tone: "dark", description: "提案已执行并完成链上结算" },
};

export const VOTE_LABEL: Record<VoteSupport, string> = {
  for: "支持",
  against: "反对",
  abstain: "弃权",
};

export interface ActionCheck {
  allowed: boolean;
  reason: string;
}

export function canClaimTask(task: Task, address: string | null, now: number): ActionCheck {
  if (!address) return { allowed: false, reason: "请先连接钱包" };
  if (task.chainStatus !== "Open") return { allowed: false, reason: "任务当前不可领取" };
  if (address.toLowerCase() === task.publisher.toLowerCase()) {
    return { allowed: false, reason: "发布者不能领取自己的任务" };
  }
  if (now >= task.deadline) return { allowed: false, reason: "任务已超过截止时间" };
  return { allowed: true, reason: "" };
}

export function canSubmitWork(task: Task, address: string | null, now: number): ActionCheck {
  if (!address) return { allowed: false, reason: "请先连接钱包" };
  if (task.chainStatus !== "Claimed") return { allowed: false, reason: "只有已领取的任务可以提交成果" };
  if (!task.worker || address.toLowerCase() !== task.worker.toLowerCase()) {
    return { allowed: false, reason: "仅任务领取者可提交成果" };
  }
  if (now >= task.deadline) return { allowed: false, reason: "任务已超过截止时间" };
  return { allowed: true, reason: "" };
}

export function canApproveWork(task: Task, address: string | null): ActionCheck {
  if (!address) return { allowed: false, reason: "请先连接钱包" };
  if (task.chainStatus !== "Submitted") return { allowed: false, reason: "只有待审核的任务可以验收" };
  if (address.toLowerCase() !== task.publisher.toLowerCase()) {
    return { allowed: false, reason: "仅任务发布者可验收" };
  }
  return { allowed: true, reason: "" };
}

export function canClaimAfterReview(task: Task, address: string | null, now: number): ActionCheck {
  if (!address) return { allowed: false, reason: "请先连接钱包" };
  if (task.chainStatus !== "Submitted") return { allowed: false, reason: "任务不在待审核状态" };
  if (!task.worker || address.toLowerCase() !== task.worker.toLowerCase()) {
    return { allowed: false, reason: "仅任务领取者可领取到期赏金" };
  }
  if (!task.reviewEndsAt || now < task.reviewEndsAt) {
    return { allowed: false, reason: "三天审核期尚未结束" };
  }
  return { allowed: true, reason: "" };
}

export function canCancelTask(task: Task, address: string | null): ActionCheck {
  if (!address) return { allowed: false, reason: "请先连接钱包" };
  if (task.chainStatus !== "Open") return { allowed: false, reason: "仅待领取任务可取消" };
  if (address.toLowerCase() !== task.publisher.toLowerCase()) {
    return { allowed: false, reason: "仅任务发布者可取消任务" };
  }
  return { allowed: true, reason: "" };
}

export function canRefundExpired(task: Task, now: number): ActionCheck {
  if (task.chainStatus !== "Open" && task.chainStatus !== "Claimed") {
    return { allowed: false, reason: "当前状态不支持过期退款" };
  }
  if (now < task.deadline) return { allowed: false, reason: "任务尚未超过截止时间" };
  return { allowed: true, reason: "" };
}

export function canOpenDispute(task: Task, address: string | null, now: number): ActionCheck {
  if (!address) return { allowed: false, reason: "请先连接钱包" };
  if (task.chainStatus !== "Submitted") return { allowed: false, reason: "只有待审核任务可以发起争议" };
  const isPublisher = address.toLowerCase() === task.publisher.toLowerCase();
  const isWorker = !!task.worker && address.toLowerCase() === task.worker.toLowerCase();
  if (!isPublisher && !isWorker) return { allowed: false, reason: "仅任务发布者或领取者可发起争议" };
  if (!task.reviewEndsAt || now >= task.reviewEndsAt) {
    return { allowed: false, reason: "审核期已结束，无法发起争议" };
  }
  return { allowed: true, reason: "" };
}

export function taskProgressPercent(task: Task): number {
  if (!task.chainStatus) return 0;
  return Math.round((TASK_STATUS_META[task.chainStatus].order / 5) * 100);
}

export function isTerminalStatus(status: TaskStatus | null): boolean {
  return status === "Completed" || status === "Cancelled" || status === "Expired" || status === "Resolved";
}

export function workerShareAmount(bountyAmount: string, workerBps: number): bigint {
  const bounty = BigInt(bountyAmount || "0");
  return bounty * BigInt(Math.max(0, Math.min(10000, workerBps))) / 10000n;
}
