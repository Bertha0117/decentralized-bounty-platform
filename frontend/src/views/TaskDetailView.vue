<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AddressChip from "@/components/AddressChip.vue";
import AppIcon from "@/components/AppIcon.vue";
import CategoryBadge from "@/components/CategoryBadge.vue";
import DisputeModal from "@/components/DisputeModal.vue";
import EmptyState from "@/components/EmptyState.vue";
import ProposalFormModal from "@/components/ProposalFormModal.vue";
import ProposalStateBadge from "@/components/ProposalStateBadge.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import SubmissionModal from "@/components/SubmissionModal.vue";
import TaskStatusRail from "@/components/TaskStatusRail.vue";
import TxHash from "@/components/TxHash.vue";
import UiModal from "@/components/UiModal.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useToastStore } from "@/stores/toast";
import { useWalletStore } from "@/stores/wallet";
import type { DisputeInput, Proposal, ProposalInput, SubmissionInput, Task } from "@/types";
import { formatDateTime, formatTimeLeft, formatToken, shortAddress } from "@/utils/format";
import {
  canApproveWork,
  canCancelTask,
  canClaimAfterReview,
  canClaimTask,
  canOpenDispute,
  canRefundExpired,
  canSubmitWork,
  TASK_STATUS_META,
} from "@/utils/task";

const route = useRoute();
const router = useRouter();
const wallet = useWalletStore();
const app = useAppStore();
const toast = useToastStore();

const taskId = computed(() => String(route.params.id || ""));
const loading = ref(true);
const error = ref("");
const task = ref<Task | null>(null);
const proposals = ref<Proposal[]>([]);
const activeTab = ref<"submissions" | "disputes" | "timeline">("submissions");
const now = ref(Math.floor(Date.now() / 1000));
const submissionOpen = ref(false);
const disputeOpen = ref(false);
const proposalOpen = ref(false);
const confirmState = ref<{
  open: boolean;
  action: "" | "approve" | "claimAfterReview" | "cancel" | "refund";
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
}>({ open: false, action: "", title: "", message: "", confirmLabel: "", danger: false });
const confirming = ref(false);

let clock: number | undefined;

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [t, p] = await Promise.all([
      repository.getTaskById(taskId.value),
      repository.getProposals().catch(() => [] as Proposal[]),
    ]);
    task.value = t;
    proposals.value = p;
    if (t.title) document.title = t.title + " · 任务详情 · BountyDAO";
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载任务详情失败";
    task.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  load();
  clock = window.setInterval(() => (now.value = Math.floor(Date.now() / 1000)), 15000);
});
onBeforeUnmount(() => {
  if (clock) window.clearInterval(clock);
});
watch(taskId, load);
watch(() => app.mode, load);

const reward = computed(() => formatToken(task.value?.bountyAmount || "0", 6, 2, true));
const reviewLeft = computed(() => (task.value?.reviewEndsAt ? formatTimeLeft(task.value.reviewEndsAt, now.value * 1000) : ""));
const isPublisher = computed(
  () => Boolean(wallet.address && task.value && task.value.publisher.toLowerCase() === wallet.address.toLowerCase())
);
const isWorker = computed(
  () => Boolean(wallet.address && task.value?.worker && task.value.worker.toLowerCase() === wallet.address.toLowerCase())
);
const roleContext = computed(() => {
  if (!task.value) return "";
  if (!wallet.isAuthenticated) return "尚未连接钱包，当前仅可浏览任务";
  if (task.value.recordStatus === "DRAFT") return isPublisher.value ? "你是该草稿的创建者" : "这是发布者的草稿";
  if (isPublisher.value && isWorker.value) return "你同时是发布者与领取者";
  if (isPublisher.value) return "当前身份：发布者";
  if (isWorker.value) return "当前身份：任务领取者";
  return "当前身份：观察者（非任务参与方）";
});

const claimCheck = computed(() => (task.value ? canClaimTask(task.value, wallet.address, now.value) : { allowed: false, reason: "" }));
const submitCheck = computed(() => (task.value ? canSubmitWork(task.value, wallet.address, now.value) : { allowed: false, reason: "" }));
const approveCheck = computed(() => (task.value ? canApproveWork(task.value, wallet.address) : { allowed: false, reason: "" }));
const claimReviewCheck = computed(() => (task.value ? canClaimAfterReview(task.value, wallet.address, now.value) : { allowed: false, reason: "" }));
const cancelCheck = computed(() => (task.value ? canCancelTask(task.value, wallet.address) : { allowed: false, reason: "" }));
const refundCheck = computed(() => (task.value ? canRefundExpired(task.value, now.value) : { allowed: false, reason: "" }));
const disputeCheck = computed(() => (task.value ? canOpenDispute(task.value, wallet.address, now.value) : { allowed: false, reason: "" }));

const linkedProposal = computed(() => {
  if (!task.value) return null;
  const chainTaskId = task.value.chainTaskId;
  const matches = proposals.value.filter(
    (p) => chainTaskId != null && p.dispute?.taskId === chainTaskId
  );
  return (
    matches.find((p) => p.state === "Active" || p.state === "Pending" || p.state === "Succeeded") ||
    matches.find((p) => p.state === "Executed") ||
    matches[0] ||
    null
  );
});

const terminal = computed(() => {
  const s = task.value?.chainStatus;
  return s === "Completed" || s === "Cancelled" || s === "Expired" || s === "Resolved";
});

const acceptanceItems = computed(() => {
  const text = task.value?.acceptanceCriteria || "";
  return text
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(\d+[.、)]|[-*•])\s*/, "").trim())
    .filter(Boolean);
});

const attachments = computed(() => {
  const t = task.value;
  if (!t) return [];
  if (t.attachmentFiles?.length) return t.attachmentFiles;
  return t.attachmentIds.map((id) => ({ id, name: id, size: 0 }));
});

const resolution = computed(() => {
  if (!task.value || !linkedProposal.value?.dispute) return null;
  const bounty = BigInt(task.value.bountyAmount || "0");
  const bps = linkedProposal.value.dispute.workerBps;
  const worker = (bounty * BigInt(bps)) / 10000n;
  return { bps, worker: worker.toString(), publisher: (bounty - worker).toString() };
});

function resultSummary(): string {
  const t = task.value;
  if (!t) return "";
  if (t.chainStatus === "Completed") return "成果已验收通过，托管赏金已支付给开发者。";
  if (t.chainStatus === "Cancelled") return "发布者已取消任务，托管赏金已退回。";
  if (t.chainStatus === "Expired") return "任务超过截止时间，已触发过期退款，赏金退回发布者。";
  if (t.chainStatus === "Resolved") return "DAO 仲裁已执行，赏金按提案比例完成分配。";
  return "";
}

function requireLogin() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return false;
  }
  return true;
}

async function onClaim() {
  if (!requireLogin() || !task.value) return;
  if (!claimCheck.value.allowed) {
    toast.warning("当前无法领取", claimCheck.value.reason);
    return;
  }
  await repository.claimTask(task.value.id);
  await load();
}

async function onSubmit(input: SubmissionInput) {
  if (!task.value) return;
  submissionOpen.value = false;
  await repository.submitWork(task.value.id, input);
  activeTab.value = "submissions";
  await load();
}

async function onDispute(input: DisputeInput) {
  if (!task.value) return;
  disputeOpen.value = false;
  const res = await repository.openDispute(task.value.id, input);
  activeTab.value = "disputes";
  await load();
  if (res.ok) {
    const outcome = res.result as { proposalId?: string } | undefined;
    if (outcome?.proposalId) {
      toast.info("已生成 DAO 仲裁提案", "提案 #" + outcome.proposalId + " 已进入投票阶段");
    }
  }
}

async function onCreateProposal(input: ProposalInput) {
  if (!task.value) return;
  if (task.value.chainTaskId == null) {
    toast.warning("无法发起仲裁提案", "任务尚未发布到链上");
    return;
  }
  proposalOpen.value = false;
  const res = await repository.createProposal({
    ...input,
    kind: "dispute",
    taskId: task.value.chainTaskId,
  });
  if (res.ok) {
    const outcome = res.result as { proposalId?: string } | undefined;
    if (outcome?.proposalId) await router.push("/dao/" + outcome.proposalId);
    else await load();
  }
}

function openConfirm(action: "approve" | "claimAfterReview" | "cancel" | "refund") {
  if (!requireLogin() || !task.value) return;
  const amount = reward.value + " mUSDC";
  if (action === "approve") {
    confirmState.value = {
      open: true,
      action,
      title: "验收通过并支付赏金",
      message: "验收通过后，" + amount + " 托管赏金将立即支付给任务领取者，任务状态变为已完成且不可撤销。",
      confirmLabel: "确认验收并支付",
      danger: false,
    };
  } else if (action === "claimAfterReview") {
    confirmState.value = {
      open: true,
      action,
      title: "领取到期赏金",
      message: "三天审核期已结束，作为任务领取者，你可以领取全部 " + amount + " 托管赏金。",
      confirmLabel: "领取到期赏金",
      danger: false,
    };
  } else if (action === "cancel") {
    confirmState.value = {
      open: true,
      action,
      title: "取消任务并退款",
      message: "取消后任务将从任务大厅下架，" + amount + " 托管赏金将退回发布者。该操作不可撤销。",
      confirmLabel: "取消任务并退款",
      danger: true,
    };
  } else {
    confirmState.value = {
      open: true,
      action,
      title: "触发过期退款",
      message: "任务已超过截止时间，任何人都可以触发退款。" + amount + " 托管赏金将退回发布者。",
      confirmLabel: "触发过期退款",
      danger: true,
    };
  }
}

async function runConfirm() {
  if (!task.value || !confirmState.value.action) return;
  confirming.value = true;
  try {
    const action = confirmState.value.action;
    let res: { ok: boolean } = { ok: false };
    if (action === "approve") res = await repository.approveWork(task.value.id);
    else if (action === "claimAfterReview") res = await repository.claimAfterReview(task.value.id);
    else if (action === "cancel") res = await repository.cancelTask(task.value.id);
    else if (action === "refund") res = await repository.refundExpired(task.value.id);
    confirmState.value.open = false;
    if (res.ok) await load();
  } finally {
    confirming.value = false;
  }
}

function downloadAttachment(id: string) {
  if (app.mode === "demo") {
    toast.info("演示模式", "附件 " + id + " 仅作界面展示；连接后端后会读取 /files/" + id + "/content");
    return;
  }
  window.open(import.meta.env.VITE_API_BASE_URL ? (import.meta.env.VITE_API_BASE_URL || "") + "/files/" + id + "/content" : "/api/files/" + id + "/content", "_blank");
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label + "已复制", shortAddress(text, 6, 4));
  } catch {
    toast.info(label, text);
  }
}
</script>

<template>
  <div class="container page">
    <div class="breadcrumb">
      <RouterLink to="/tasks" class="back-link"><AppIcon name="arrow-left" :size="15" /> 返回任务大厅</RouterLink>
      <span v-if="task" class="mono muted">任务 #{{ task.id }} · 链上 ID {{ task.chainTaskId ?? "未发布" }}</span>
    </div>

    <div v-if="loading" class="stack">
      <div class="card card-pad">
        <div class="skeleton" style="width: 30%; height: 24px" />
        <div class="skeleton mt-16" style="width: 70%; height: 36px" />
        <div class="skeleton mt-16" style="width: 55%; height: 20px" />
      </div>
      <div class="detail-grid">
        <div class="card card-pad"><div class="skeleton" style="width: 100%; height: 260px" /></div>
        <div class="card card-pad"><div class="skeleton" style="width: 100%; height: 260px" /></div>
      </div>
    </div>

    <EmptyState v-else-if="error || !task" icon="alert-circle" title="任务不存在或加载失败" :description="error || '没有找到对应的任务记录'">
      <RouterLink to="/tasks" class="btn btn-primary btn-sm">返回任务大厅</RouterLink>
    </EmptyState>

    <template v-else>
      <section class="task-hero card">
        <div class="task-hero-main">
          <div class="row row-wrap">
            <CategoryBadge :category="task.category" />
            <StatusBadge :status="task.chainStatus" />
            <span v-if="task.recordStatus === 'DRAFT'" class="badge tone-warning">草稿</span>
            <span class="mono small muted">#{{ task.id }}</span>
          </div>
          <h1 class="task-hero-title">{{ task.title }}</h1>
          <div class="task-hero-meta">
            <span class="hero-meta-item">
              <span class="hero-meta-label">发布者</span>
              <AddressChip :address="task.publisher" />
            </span>
            <span class="hero-meta-item">
              <span class="hero-meta-label">领取者</span>
              <AddressChip v-if="task.worker" :address="task.worker" />
              <span v-else class="muted small">尚未领取</span>
            </span>
            <span class="hero-meta-item">
              <AppIcon name="calendar" :size="14" />
              <span>{{ formatDateTime(task.createdAt) }} 发布</span>
            </span>
            <span class="hero-meta-item" :class="{ expired: task.deadline < now && !terminal }">
              <AppIcon name="clock" :size="14" />
              <span>{{ terminal ? "截止 " + formatDateTime(task.deadline) : formatTimeLeft(task.deadline) }}</span>
            </span>
          </div>
        </div>
        <div class="reward-box">
          <span class="reward-label">托管赏金</span>
          <div class="reward-big"><span class="nums">{{ reward }}</span> <small>mUSDC</small></div>
          <span class="reward-note"><AppIcon name="lock" :size="13" /> BountyEscrow 托管</span>
          <span v-if="task.chainStatus === 'Submitted' && task.reviewEndsAt" class="review-left">
            <AppIcon name="clock" :size="13" /> 审核期 {{ reviewLeft }}
          </span>
        </div>
      </section>

      <div class="detail-grid mt-24">
        <div class="detail-main stack">
          <section class="card card-pad">
            <h2 class="block-title">任务说明</h2>
            <p class="description-text">{{ task.description }}</p>

            <template v-if="acceptanceItems.length">
              <hr class="divider mt-24 mb-16" />
              <h2 class="block-title">验收标准</h2>
              <ul class="acceptance-list">
                <li v-for="(item, i) in acceptanceItems" :key="i">
                  <span class="acceptance-no mono">{{ String(i + 1).padStart(2, "0") }}</span>
                  <span>{{ item }}</span>
                </li>
              </ul>
            </template>

            <template v-if="attachments.length">
              <hr class="divider mt-24 mb-16" />
              <h2 class="block-title">任务附件</h2>
              <ul class="attachment-list">
                <li v-for="f in attachments" :key="f.id">
                  <span class="attachment-icon"><AppIcon name="file" :size="16" /></span>
                  <span class="attachment-name">{{ f.name }}</span>
                  <span v-if="f.size" class="attachment-size mono">{{ (f.size / 1024).toFixed(0) }} KB</span>
                  <button type="button" class="btn btn-ghost btn-sm" @click="downloadAttachment(f.id)">
                    <AppIcon name="eye" :size="14" /> 查看
                  </button>
                </li>
              </ul>
            </template>
          </section>

          <section class="card detail-tabs-card">
            <div class="tabs">
              <button type="button" class="tab" :class="{ active: activeTab === 'submissions' }" @click="activeTab = 'submissions'">
                <AppIcon name="send" :size="15" /> 成果记录 <span class="tab-count">{{ task.submissions.length }}</span>
              </button>
              <button type="button" class="tab" :class="{ active: activeTab === 'disputes' }" @click="activeTab = 'disputes'">
                <AppIcon name="scale" :size="15" /> 争议记录 <span class="tab-count">{{ task.disputes.length }}</span>
              </button>
              <button type="button" class="tab" :class="{ active: activeTab === 'timeline' }" @click="activeTab = 'timeline'">
                <AppIcon name="history" :size="15" /> 流转时间线 <span class="tab-count">{{ task.events.length }}</span>
              </button>
            </div>

            <div class="tab-body">
              <template v-if="activeTab === 'submissions'">
                <div class="between mb-16">
                  <p class="tab-note">成果快照保存后不可修改；摘要 resultHash 会原样传入 submitWork。</p>
                  <button v-if="submitCheck.allowed" type="button" class="btn btn-accent btn-sm" @click="submissionOpen = true">
                    <AppIcon name="send" :size="14" /> 提交成果
                  </button>
                  <span v-else-if="task.chainStatus === 'Claimed' && wallet.isAuthenticated" class="hint">{{ submitCheck.reason }}</span>
                </div>
                <div v-if="task.submissions.length" class="record-list">
                  <article v-for="(sub, idx) in task.submissions" :key="sub.id" class="record-card">
                    <div class="record-head">
                      <div class="row row-wrap">
                        <AddressChip :address="sub.author" />
                        <span class="badge" :class="sub.confirmationStatus === 'CONFIRMED' ? 'tone-success badge-dot' : 'tone-warning badge-dot'">
                          {{ sub.confirmationStatus === "CONFIRMED" ? "已上链确认" : "仅链下保存" }}
                        </span>
                        <span v-if="idx === 0" class="badge tone-dark">当前成果</span>
                      </div>
                      <span class="small muted">{{ formatDateTime(sub.createdAt) }}</span>
                    </div>
                    <p class="record-text">{{ sub.description }}</p>
                    <div v-if="sub.repositoryUrl" class="record-link-row">
                      <AppIcon name="github" :size="15" />
                      <a :href="sub.repositoryUrl" target="_blank" rel="noopener noreferrer" class="link">{{ sub.repositoryUrl }}</a>
                    </div>
                    <div v-if="sub.fileNames.length" class="record-files">
                      <span v-for="f in sub.fileNames" :key="f" class="chip"><AppIcon name="paperclip" :size="12" /> {{ f }}</span>
                    </div>
                    <div class="record-hash-row">
                      <span class="hash-label">resultHash</span>
                      <button type="button" class="hash-value mono" title="复制 resultHash" @click="copyText(sub.resultHash, 'resultHash')">
                        {{ sub.resultHash.slice(0, 18) }}…{{ sub.resultHash.slice(-10) }}
                        <AppIcon name="copy" :size="12" />
                      </button>
                      <TxHash v-if="sub.txHash" :hash="sub.txHash" :link="!app.isDemo" />
                    </div>
                  </article>
                </div>
                <EmptyState v-else icon="send" title="还没有提交成果" description="任务领取者提交成果后，会在这里展示不可变成果快照与上链摘要。" />
              </template>

              <template v-else-if="activeTab === 'disputes'">
                <div class="between mb-16">
                  <p class="tab-note">争议只能在提交后的 3 天审核期内由发布者或领取者发起，发起后赏金冻结。</p>
                  <button v-if="disputeCheck.allowed" type="button" class="btn btn-danger btn-sm" @click="disputeOpen = true">
                    <AppIcon name="scale" :size="14" /> 发起争议
                  </button>
                </div>
                <div v-if="task.disputes.length" class="record-list">
                  <article v-for="d in task.disputes" :key="d.id" class="record-card dispute">
                    <div class="record-head">
                      <div class="row row-wrap">
                        <AddressChip :address="d.author" />
                        <span class="badge tone-danger badge-dot">争议证据</span>
                        <span class="badge" :class="d.confirmationStatus === 'CONFIRMED' ? 'tone-success badge-dot' : 'tone-warning badge-dot'">
                          {{ d.confirmationStatus === "CONFIRMED" ? "已上链确认" : "仅链下保存" }}
                        </span>
                      </div>
                      <span class="small muted">{{ formatDateTime(d.createdAt) }}</span>
                    </div>
                    <p class="record-text">{{ d.reason }}</p>
                    <div v-if="d.fileNames.length" class="record-files">
                      <span v-for="f in d.fileNames" :key="f" class="chip"><AppIcon name="paperclip" :size="12" /> {{ f }}</span>
                    </div>
                    <div class="record-hash-row">
                      <span class="hash-label">evidenceHash</span>
                      <button type="button" class="hash-value mono" title="复制 evidenceHash" @click="copyText(d.evidenceHash, 'evidenceHash')">
                        {{ d.evidenceHash.slice(0, 18) }}…{{ d.evidenceHash.slice(-10) }}
                        <AppIcon name="copy" :size="12" />
                      </button>
                      <TxHash v-if="d.txHash" :hash="d.txHash" :link="!app.isDemo" />
                    </div>
                  </article>
                </div>
                <EmptyState v-else icon="scale" title="没有争议记录" description="若对成果存在异议，可在审核期内发起争议，由 DAO 投票仲裁。" />
              </template>

              <template v-else>
                <div v-if="task.events.length" class="timeline">
                  <div v-for="e in task.events.slice().reverse()" :key="e.id" class="timeline-item">
                    <span class="timeline-dot" />
                    <div class="timeline-body">
                      <div class="timeline-head">
                        <strong>{{ e.title }}</strong>
                        <span class="small muted">{{ formatDateTime(e.time) }}</span>
                      </div>
                      <p class="timeline-detail">{{ e.detail }}</p>
                      <div class="timeline-meta">
                        <span v-if="e.actor" class="mono">{{ shortAddress(e.actor) }}</span>
                        <span class="mono">区块 #{{ e.blockNumber }}</span>
                        <span class="badge tone-neutral">{{ e.event }}</span>
                        <TxHash :hash="e.txHash" :link="!app.isDemo" />
                      </div>
                    </div>
                  </div>
                </div>
                <EmptyState v-else icon="history" title="还没有链上事件" description="任务发布后，TaskCreated、TaskClaimed 等事件会记录在这里。" />
              </template>
            </div>
          </section>
        </div>

        <aside class="detail-side stack">
          <section class="card card-pad action-card">
            <div class="between">
              <h2 class="block-title">操作面板</h2>
              <span class="badge tone-neutral">{{ task.chainStatus ? TASK_STATUS_META[task.chainStatus].label : "草稿" }}</span>
            </div>
            <p class="role-context"><AppIcon name="user" :size="14" /> {{ roleContext }}</p>

            <div v-if="terminal" class="result-box">
              <span class="result-icon"><AppIcon name="check-circle" :size="22" /></span>
              <div>
                <strong>{{ TASK_STATUS_META[task.chainStatus!].label }}</strong>
                <p>{{ resultSummary() }}</p>
                <div v-if="task.chainStatus === 'Resolved' && resolution" class="resolution">
                  <span>开发者 {{ (resolution.bps / 100).toFixed(0) }}% · {{ formatToken(resolution.worker, 6, 2) }} mUSDC</span>
                  <span>发布者 {{ (100 - resolution.bps / 100).toFixed(0) }}% · {{ formatToken(resolution.publisher, 6, 2) }} mUSDC</span>
                </div>
              </div>
            </div>

            <template v-else-if="task.recordStatus === 'DRAFT'">
              <p class="action-hint">该任务仍是链下草稿，尚未托管赏金与写入链上。</p>
              <RouterLink v-if="isPublisher" :to="'/publish?draft=' + task.id" class="btn btn-primary btn-block">
                <AppIcon name="edit" :size="15" /> 继续编辑草稿
              </RouterLink>
            </template>

            <template v-else>
              <div v-if="!wallet.isAuthenticated" class="action-stack">
                <p class="action-hint">连接钱包或选择演示身份后，才能按角色执行领取、提交、验收和争议操作。</p>
                <button type="button" class="btn btn-primary btn-block" @click="wallet.openModal(route.fullPath)">
                  <AppIcon name="wallet" :size="16" /> 连接钱包后操作
                </button>
              </div>

              <template v-else>
                <div v-if="task.chainStatus === 'Open'" class="action-stack">
                  <template v-if="isPublisher">
                    <button type="button" class="btn btn-danger btn-block" @click="openConfirm('cancel')">
                      <AppIcon name="x" :size="15" /> 取消任务并退款
                    </button>
                    <p class="action-hint">发布者不能领取自己的任务；可取消任务并收回托管赏金。</p>
                  </template>
                  <template v-else>
                    <button type="button" class="btn btn-accent btn-block" :disabled="!claimCheck.allowed" :title="claimCheck.reason" @click="onClaim">
                      <AppIcon name="target" :size="16" /> 领取任务
                    </button>
                    <p class="action-hint">{{ claimCheck.allowed ? "领取后任务进入进行中状态，请在截止时间前提交成果。" : claimCheck.reason }}</p>
                  </template>
                  <button v-if="refundCheck.allowed" type="button" class="btn btn-danger btn-block" @click="openConfirm('refund')">
                    <AppIcon name="unlock" :size="15" /> 触发过期退款
                  </button>
                </div>

                <div v-else-if="task.chainStatus === 'Claimed'" class="action-stack">
                  <template v-if="isWorker">
                    <button type="button" class="btn btn-accent btn-block" :disabled="!submitCheck.allowed" :title="submitCheck.reason" @click="submissionOpen = true">
                      <AppIcon name="send" :size="15" /> 提交成果
                    </button>
                    <p class="action-hint">{{ submitCheck.allowed ? "提交成果快照并调用 submitWork(resultHash) 上链。" : submitCheck.reason }}</p>
                  </template>
                  <p v-else class="action-hint">任务已被领取，等待领取者提交成果。</p>
                  <button v-if="refundCheck.allowed" type="button" class="btn btn-danger btn-block" @click="openConfirm('refund')">
                    <AppIcon name="unlock" :size="15" /> 触发过期退款
                  </button>
                </div>

                <div v-else-if="task.chainStatus === 'Submitted'" class="action-stack">
                  <button v-if="isPublisher" type="button" class="btn btn-accent btn-block" :disabled="!approveCheck.allowed" :title="approveCheck.reason" @click="openConfirm('approve')">
                    <AppIcon name="check-circle" :size="16" /> 验收通过并支付赏金
                  </button>
                  <button v-if="claimReviewCheck.allowed" type="button" class="btn btn-accent btn-block" @click="openConfirm('claimAfterReview')">
                    <AppIcon name="coins" :size="16" /> 领取到期赏金
                  </button>
                  <button v-if="disputeCheck.allowed" type="button" class="btn btn-danger btn-block" @click="disputeOpen = true">
                    <AppIcon name="scale" :size="15" /> 发起争议
                  </button>
                  <p class="action-hint">
                    {{ isPublisher ? "你可以验收通过，或在审核期内发起争议。" : isWorker ? (disputeCheck.allowed ? "发布者验收前，你可以发起争议；审核期结束后可领取到期赏金。" : claimReviewCheck.allowed ? "审核期已结束，可领取全部托管赏金。" : "等待发布者验收。") : "仅任务发布者或领取者可操作。" }}
                  </p>
                </div>

                <div v-else-if="task.chainStatus === 'Disputed'" class="action-stack">
                  <template v-if="linkedProposal">
                    <div class="proposal-box">
                      <div class="between">
                        <span class="small muted">仲裁提案 #{{ linkedProposal.id }}</span>
                        <ProposalStateBadge :state="linkedProposal.state" />
                      </div>
                      <strong>{{ linkedProposal.title }}</strong>
                      <p v-if="linkedProposal.dispute">建议分配：开发者 {{ (linkedProposal.dispute.workerBps / 100).toFixed(0) }}% / 发布者 {{ (100 - linkedProposal.dispute.workerBps / 100).toFixed(0) }}%</p>
                    </div>
                    <RouterLink :to="'/dao/' + linkedProposal.id" class="btn btn-primary btn-block">
                      <AppIcon name="landmark" :size="15" /> 查看仲裁提案与投票
                    </RouterLink>
                    <p class="action-hint">争议期间赏金保持冻结，最终由 Governor 执行结果结算，任务状态由后端同步为 Resolved。</p>
                  </template>
                  <template v-else>
                    <p class="action-hint">赏金已冻结，但还没有对应的 DAO 仲裁提案。</p>
                    <button type="button" class="btn btn-accent btn-block" @click="proposalOpen = true">
                      <AppIcon name="landmark" :size="15" /> 发起仲裁提案
                    </button>
                  </template>
                </div>
              </template>
            </template>
          </section>

          <section class="card card-pad">
            <h2 class="block-title">任务状态</h2>
            <TaskStatusRail :task="task" />
          </section>

          <section class="card card-pad">
            <h2 class="block-title">任务参与方</h2>
            <div class="party-list">
              <div class="party-row">
                <span class="party-role"><AppIcon name="briefcase" :size="14" /> 发布者</span>
                <AddressChip :address="task.publisher" />
              </div>
              <div class="party-row">
                <span class="party-role"><AppIcon name="user" :size="14" /> 领取者</span>
                <AddressChip v-if="task.worker" :address="task.worker" />
                <span v-else class="muted small">尚未领取</span>
              </div>
            </div>
          </section>

          <section class="card card-pad">
            <h2 class="block-title">链上信息</h2>
            <dl class="chain-info">
              <div>
                <dt>chainTaskId</dt>
                <dd class="mono">{{ task.chainTaskId ?? "未发布" }}</dd>
              </div>
              <div>
                <dt>metadataId</dt>
                <dd>
                  <button type="button" class="hash-value mono" @click="copyText(task.metadataId, 'metadataId')">
                    {{ task.metadataId.slice(0, 14) }}…{{ task.metadataId.slice(-6) }}
                    <AppIcon name="copy" :size="12" />
                  </button>
                </dd>
              </div>
              <div>
                <dt>同步状态</dt>
                <dd><span class="badge" :class="task.syncStatus === 'CONFIRMED' ? 'tone-success badge-dot' : 'tone-warning badge-dot'">{{ task.syncStatus }}</span></dd>
              </div>
              <div>
                <dt>最新同步区块</dt>
                <dd class="mono">{{ task.lastSyncedBlock ? "#" + task.lastSyncedBlock : "—" }}</dd>
              </div>
              <div>
                <dt>托管合约</dt>
                <dd>
                  <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.BountyEscrow" target="_blank" rel="noopener noreferrer" class="link mono">
                    {{ shortAddress(CONTRACTS.BountyEscrow, 6, 4) }} ↗
                  </a>
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

      <SubmissionModal v-model="submissionOpen" :task="task" @submit="onSubmit" />
      <DisputeModal v-model="disputeOpen" :task="task" @submit="onDispute" />
      <ProposalFormModal
        v-model="proposalOpen"
        :disputed-tasks="task.chainTaskId == null ? [] : [task]"
        :preset-task-id="task.chainTaskId"
        @submit="onCreateProposal"
      />

      <UiModal v-model="confirmState.open" size="sm" :title="confirmState.title" :close-on-backdrop="!confirming">
        <p class="confirm-text">{{ confirmState.message }}</p>
        <div class="confirm-note">
          <AppIcon name="shield-check" :size="15" />
          <span>交易将由钱包签名，后端核验收据与事件后才会把任务标记为成功。</span>
        </div>
        <template #footer>
          <button type="button" class="btn btn-ghost" :disabled="confirming" @click="confirmState.open = false">返回</button>
          <button type="button" class="btn" :class="confirmState.danger ? 'btn-danger-solid' : 'btn-accent'" :disabled="confirming" @click="runConfirm">
            <AppIcon :name="confirming ? 'loader' : 'check'" :size="15" :spin="confirming" />
            {{ confirmState.confirmLabel }}
          </button>
        </template>
      </UiModal>
    </template>
  </div>
</template>

<style scoped>
.breadcrumb {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
  font-size: 12px;
}
.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-3);
  font-weight: 500;
}
.back-link:hover {
  color: var(--ink);
}
.task-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 28px;
  padding: 26px;
  flex-wrap: wrap;
}
.task-hero-main {
  flex: 1;
  min-width: 260px;
}
.task-hero-title {
  margin-top: 12px;
  font-size: 30px;
  line-height: 1.25;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.task-hero-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 16px;
  font-size: 12px;
  color: var(--ink-3);
}
.hero-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.hero-meta-label {
  color: var(--ink-4);
}
.hero-meta-item.expired {
  color: var(--danger);
}
.reward-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  padding: 16px 18px;
  border-radius: 10px;
  background: var(--black-2);
  color: #fff;
  min-width: 210px;
}
.reward-label {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}
.reward-big {
  font-size: 30px;
  font-weight: 600;
  line-height: 1.15;
  color: var(--lime-bright);
  font-variant-numeric: tabular-nums;
}
.reward-big small {
  font-size: 12px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.56);
}
.reward-note,
.review-left {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.52);
}
.review-left {
  color: #FCD34D;
}
.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 20px;
  align-items: start;
}
.detail-main,
.detail-side {
  min-width: 0;
}
.block-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 12px;
}
.description-text {
  color: var(--ink-2);
  font-size: 14px;
  line-height: 1.8;
  white-space: pre-line;
}
.acceptance-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.acceptance-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.6;
}
.acceptance-no {
  display: inline-grid;
  place-items: center;
  min-width: 26px;
  height: 22px;
  border-radius: 6px;
  background: var(--lime-soft);
  color: var(--lime-ink);
  font-size: 10px;
  font-weight: 700;
  flex: none;
  margin-top: 1px;
}
.attachment-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.attachment-list li {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
  font-size: 13px;
}
.attachment-icon {
  color: var(--ink-3);
  flex: none;
}
.attachment-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attachment-size {
  font-size: 11px;
  color: var(--ink-3);
  flex: none;
}
.detail-tabs-card {
  overflow: hidden;
}
.detail-tabs-card .tabs {
  padding: 0 14px;
}
.tab-body {
  padding: 18px;
}
.tab-note {
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.5;
  max-width: 520px;
}
.record-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.record-card {
  padding: 15px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
}
.record-card.dispute {
  background: #FFF7F7;
  border-color: #F6D5D5;
}
.record-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.record-text {
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.7;
  white-space: pre-line;
}
.record-link-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
  min-width: 0;
}
.record-link-row .link {
  overflow-wrap: anywhere;
}
.record-files {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 9px;
}
.record-hash-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px dashed var(--line-strong);
  font-size: 11px;
}
.hash-label {
  color: var(--ink-3);
  font-family: var(--font-mono);
}
.hash-value {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--ink-2);
  font-size: 11px;
  padding: 2px 4px;
  border-radius: 4px;
}
.hash-value:hover {
  background: var(--surface-3);
  color: var(--ink);
}
.timeline {
  display: flex;
  flex-direction: column;
}
.timeline-item {
  position: relative;
  display: flex;
  gap: 13px;
  padding-bottom: 20px;
}
.timeline-item:not(:last-child)::before {
  content: "";
  position: absolute;
  left: 5px;
  top: 14px;
  bottom: 0;
  width: 1px;
  background: var(--line);
}
.timeline-dot {
  width: 11px;
  height: 11px;
  margin-top: 5px;
  border-radius: 50%;
  border: 2px solid var(--surface);
  background: var(--lime-strong);
  box-shadow: 0 0 0 1px var(--lime-strong);
  flex: none;
  z-index: 1;
}
.timeline-body {
  min-width: 0;
  flex: 1;
}
.timeline-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.timeline-head strong {
  font-size: 13px;
  font-weight: 600;
}
.timeline-detail {
  margin-top: 3px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
}
.timeline-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 7px;
  font-size: 11px;
  color: var(--ink-3);
}
.action-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.action-card .block-title {
  margin-bottom: 0;
}
.role-context {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 12px;
  color: var(--ink-2);
}
.action-stack {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.action-hint {
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
}
.result-box {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 8px;
  background: var(--lime-soft);
  border: 1px solid #D7EFA7;
}
.result-box strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--lime-ink);
}
.result-box p {
  margin-top: 2px;
  font-size: 12px;
  color: #40551A;
  line-height: 1.5;
}
.result-icon {
  color: var(--lime-strong);
  flex: none;
}
.resolution {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 7px;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--lime-ink);
}
.proposal-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: 8px;
  background: var(--danger-soft);
  border: 1px solid #F6C5C5;
}
.proposal-box strong {
  font-size: 13px;
  font-weight: 600;
  color: #7F1D1D;
  line-height: 1.45;
}
.proposal-box p {
  font-size: 11px;
  color: #991B1B;
}
.party-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.party-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.party-role {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--ink-3);
}
.chain-info {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 0;
}
.chain-info > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
}
.chain-info dt {
  color: var(--ink-3);
}
.chain-info dd {
  margin: 0;
  color: var(--ink);
  font-weight: 500;
  text-align: right;
  min-width: 0;
  overflow-wrap: anywhere;
}
.confirm-text {
  font-size: 14px;
  color: var(--ink-2);
  line-height: 1.7;
}
.confirm-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 14px;
  padding: 10px 11px;
  border-radius: 7px;
  background: var(--surface-2);
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.5;
}
@media (max-width: 1020px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .detail-side {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
  .detail-side .action-card {
    grid-column: 1 / -1;
  }
}
@media (max-width: 720px) {
  .task-hero {
    padding: 18px;
  }
  .task-hero-title {
    font-size: 23px;
  }
  .reward-box {
    width: 100%;
    align-items: flex-start;
    min-width: 0;
  }
  .detail-side {
    grid-template-columns: minmax(0, 1fr);
  }
  .tab-body {
    padding: 14px;
  }
}
</style>
