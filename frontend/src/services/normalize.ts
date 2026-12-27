import type { Proposal, Task, TaskCategory, TaskStatus, VoteRecord, VoteSupport } from "@/types";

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

function toNullableStr(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  return String(v);
}

export function normalizeTask(raw: Record<string, any>): Task {
  const chainStatus = (raw.chainStatus || raw.statusName || null) as TaskStatus | null;
  const submissions = Array.isArray(raw.submissions)
    ? raw.submissions.map(normalizeSubmission)
    : [];
  const disputes = Array.isArray(raw.disputes) ? raw.disputes.map(normalizeDispute) : [];
  const id = toStr(raw.offchainTaskId ?? raw.id ?? raw.chainTaskId);
  const offchainTaskId =
    raw.offchainTaskId !== undefined ? toNullableStr(raw.offchainTaskId) : toNullableStr(raw.id);
  return {
    id,
    offchainTaskId,
    chainTaskId: toNullableNum(raw.chainTaskId),
    metadataId: toStr(raw.metadataId),
    title: toStr(raw.title, "链上任务 #" + toStr(raw.chainTaskId, id)),
    description: toStr(raw.description, "该任务没有关联的链下描述。"),
    category: (raw.category || "OTHER") as TaskCategory,
    bountyAmount: toStr(raw.bountyAmount, "0"),
    deadline: toNum(raw.deadline),
    acceptanceCriteria: toStr(raw.acceptanceCriteria, ""),
    attachmentIds: Array.isArray(raw.attachmentIds) ? raw.attachmentIds.map(String) : [],
    attachmentFiles: Array.isArray(raw.attachmentFiles) ? raw.attachmentFiles : [],
    publisher: toStr(raw.publisher),
    worker: raw.worker ? toStr(raw.worker) : null,
    recordStatus: raw.recordStatus === "DRAFT" ? "DRAFT" : "PUBLISHED",
    chainStatus,
    syncStatus: (raw.syncStatus || "CONFIRMED") as Task["syncStatus"],
    reviewEndsAt: toNullableNum(raw.reviewEndsAt),
    version: toNum(raw.version, 1),
    lastSyncedBlock: toNullableNum(raw.lastSyncedBlock),
    createdAt: toStr(raw.createdAt, new Date().toISOString()),
    updatedAt: toStr(raw.updatedAt, toStr(raw.createdAt, new Date().toISOString())),
    submissions,
    disputes,
    events: Array.isArray(raw.events) ? raw.events : [],
  };
}

export function normalizeSubmission(raw: Record<string, any>): Task["submissions"][number] {
  return {
    id: toStr(raw.id),
    taskId: toStr(raw.taskId),
    author: toStr(raw.author),
    description: toStr(raw.description),
    repositoryUrl: raw.repositoryUrl ? toStr(raw.repositoryUrl) : undefined,
    fileNames: Array.isArray(raw.fileNames) ? raw.fileNames.map(String) : [],
    resultHash: toStr(raw.resultHash),
    confirmationStatus: raw.confirmationStatus === "CONFIRMED" ? "CONFIRMED" : "OFFCHAIN_ONLY",
    txHash: raw.txHash ? toStr(raw.txHash) : undefined,
    createdAt: toStr(raw.createdAt, new Date().toISOString()),
  };
}

export function normalizeDispute(raw: Record<string, any>): Task["disputes"][number] {
  return {
    id: toStr(raw.id),
    taskId: toStr(raw.taskId),
    author: toStr(raw.author),
    reason: toStr(raw.reason),
    fileNames: Array.isArray(raw.fileNames) ? raw.fileNames.map(String) : [],
    evidenceHash: toStr(raw.evidenceHash),
    confirmationStatus: raw.confirmationStatus === "CONFIRMED" ? "CONFIRMED" : "OFFCHAIN_ONLY",
    txHash: raw.txHash ? toStr(raw.txHash) : undefined,
    createdAt: toStr(raw.createdAt, new Date().toISOString()),
  };
}

function normalizeVoteSupport(value: unknown): VoteSupport {
  if (value === "for" || value === "against" || value === "abstain") return value;
  const code = Number(value);
  if (code === 1) return "for";
  if (code === 0) return "against";
  return "abstain";
}

export function normalizeVoteRecord(raw: Record<string, any>): VoteRecord {
  const data = raw.data && typeof raw.data === "object" ? raw.data : {};
  const blockTime = Number(raw.blockTime);
  return {
    voter: toStr(raw.voter ?? data.voter ?? raw.actor ?? raw.recipient),
    support: normalizeVoteSupport(raw.support ?? data.support),
    weight: toStr(raw.weight ?? data.weight, "0"),
    txHash: toStr(raw.txHash),
    time:
      toStr(raw.time) ||
      (Number.isFinite(blockTime) && blockTime > 0
        ? new Date(blockTime * 1000).toISOString()
        : toStr(raw.createdAt, new Date().toISOString())),
  };
}

const PROPOSAL_STATES: Proposal["state"][] = [
  "Pending",
  "Active",
  "Canceled",
  "Defeated",
  "Succeeded",
  "Queued",
  "Expired",
  "Executed",
];

export function normalizeProposal(raw: Record<string, any>): Proposal {
  const id = toStr(raw.proposalId ?? raw.id);
  const rawState = toStr(raw.state || raw.cachedState, "Pending");
  const state = PROPOSAL_STATES.includes(rawState as Proposal["state"])
    ? (rawState as Proposal["state"])
    : "Pending";
  const description = toStr(raw.description);
  const shortId = id.length > 18 ? id.slice(0, 8) + "…" + id.slice(-6) : id;
  const fallbackTitle =
    (raw.dispute ? "争议仲裁提案" : "治理提案") + (shortId ? " #" + shortId : "");
  return {
    id,
    title: toStr(raw.title).trim() || fallbackTitle,
    description,
    proposer: toStr(raw.proposer),
    state,
    createdAt: toStr(raw.createdAt, new Date().toISOString()),
    snapshotBlock: toNum(raw.snapshotBlock ?? raw.voteStart),
    deadlineBlock: toNum(raw.deadlineBlock ?? raw.voteEnd),
    forVotes: toStr(raw.forVotes, "0"),
    againstVotes: toStr(raw.againstVotes, "0"),
    abstainVotes: toStr(raw.abstainVotes, "0"),
    quorum: toStr(raw.quorum, "0"),
    targets: Array.isArray(raw.targets) ? raw.targets.map(String) : [],
    values: Array.isArray(raw.values) ? raw.values.map(String) : [],
    calldatas: Array.isArray(raw.calldatas) ? raw.calldatas.map(String) : [],
    descriptionHash: toStr(raw.descriptionHash),
    dispute: raw.dispute
      ? {
          taskId: toNum(raw.dispute.chainTaskId ?? raw.dispute.taskId),
          workerBps: toNum(raw.dispute.workerBps),
        }
      : null,
    votes: Array.isArray(raw.votes) ? raw.votes.map(normalizeVoteRecord) : [],
  };
}
