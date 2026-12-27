<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import AddressChip from "@/components/AddressChip.vue";
import AppIcon from "@/components/AppIcon.vue";
import DataChart from "@/components/DataChart.vue";
import EmptyState from "@/components/EmptyState.vue";
import ProposalStateBadge from "@/components/ProposalStateBadge.vue";
import StatusBadge from "@/components/StatusBadge.vue";
import TxHash from "@/components/TxHash.vue";
import UiModal from "@/components/UiModal.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useToastStore } from "@/stores/toast";
import { useWalletStore } from "@/stores/wallet";
import type { Proposal, Task, VoteSupport } from "@/types";
import { donutChartOption } from "@/utils/charts";
import { formatDateTime, formatDateTimeShort, formatRelative, formatToken, shortAddress, shortHash } from "@/utils/format";
import { PROPOSAL_STATE_META, VOTE_LABEL } from "@/utils/task";

const route = useRoute();
const app = useAppStore();
const wallet = useWalletStore();
const toast = useToastStore();

const proposalId = computed(() => String(route.params.id || ""));
const loading = ref(true);
const error = ref("");
const proposal = ref<Proposal | null>(null);
const linkedTask = ref<Task | null>(null);
const voting = ref({ delegate: "", votes: "0", proposalThreshold: "100000000000000000000", meetsCurrentProposalThreshold: false, asOfBlock: 0 });
const pendingSupport = ref<VoteSupport | null>(null);
const confirmVoteOpen = ref(false);
const confirmExecuteOpen = ref(false);
const busy = ref(false);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [detail, power] = await Promise.all([
      repository.getProposalById(proposalId.value),
      repository.getVotingPower().catch(() => null),
    ]);
    proposal.value = detail.proposal;
    linkedTask.value = detail.task;
    if (power) voting.value = power;
    document.title = detail.proposal.title + " · 提案详情 · BountyDAO";
  } catch (e) {
    error.value = e instanceof Error ? e.message : "加载提案失败";
    proposal.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(proposalId, load);
watch(() => app.mode, load);
watch(() => wallet.address, load);

const voteNumbers = computed(() => {
  const p = proposal.value;
  if (!p) return { forVal: 0, againstVal: 0, abstainVal: 0, total: 0, forPct: 0, againstPct: 0, abstainPct: 0, quorumPct: 0 };
  const forVal = Number(formatToken(p.forVotes, 18, 0).replace(/,/g, ""));
  const againstVal = Number(formatToken(p.againstVotes, 18, 0).replace(/,/g, ""));
  const abstainVal = Number(formatToken(p.abstainVotes, 18, 0).replace(/,/g, ""));
  const total = forVal + againstVal + abstainVal;
  const quorum = Number(formatToken(p.quorum, 18, 0).replace(/,/g, ""));
  return {
    forVal,
    againstVal,
    abstainVal,
    total,
    forPct: total > 0 ? (forVal / total) * 100 : 0,
    againstPct: total > 0 ? (againstVal / total) * 100 : 0,
    abstainPct: total > 0 ? (abstainVal / total) * 100 : 0,
    quorumPct: quorum > 0 ? Math.min(100, (total / quorum) * 100) : 0,
  };
});

const donutOption = computed(() => {
  const v = voteNumbers.value;
  return donutChartOption(
    [
      { name: "支持", value: v.forVal, color: "#65A30D" },
      { name: "反对", value: v.againstVal, color: "#111827" },
      { name: "弃权", value: v.abstainVal, color: "#C7C9C4" },
    ],
    formatToken(proposal.value?.forVotes ? (BigInt(proposal.value.forVotes) + BigInt(proposal.value.againstVotes) + BigInt(proposal.value.abstainVotes)).toString() : "0", 18, 0, true),
    "总票数 BOUNTY"
  );
});

const hasVoted = computed<VoteSupport | null>(() => {
  const p = proposal.value;
  if (!p || !wallet.address) return null;
  const found = p.votes.find(
    (v) => String(v.voter || "").toLowerCase() === wallet.address!.toLowerCase()
  );
  return found ? found.support : null;
});

const votingPower = computed(() => BigInt(voting.value.votes || "0"));
const canVote = computed(() => proposal.value?.state === "Active" && !hasVoted.value && votingPower.value > 0n);

const resolution = computed(() => {
  const p = proposal.value;
  if (!p?.dispute || !linkedTask.value) return null;
  const bounty = BigInt(linkedTask.value.bountyAmount || "0");
  const bps = p.dispute.workerBps;
  const worker = (bounty * BigInt(bps)) / 10000n;
  return { bps, worker: worker.toString(), refund: (bounty - worker).toString() };
});

const stateNote = computed(() => {
  const s = proposal.value?.state;
  if (!s) return "";
  return PROPOSAL_STATE_META[s]?.description || "";
});

function chooseVote(support: VoteSupport) {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  if (!proposal.value) return;
  if (hasVoted.value) {
    toast.info("你已经投过票", "当前投票：" + VOTE_LABEL[hasVoted.value]);
    return;
  }
  if (votingPower.value <= 0n) {
    toast.warning("没有可用投票权", "请先在 DAO 页面委托给自己，或切换为持有 BOUNTY 的演示身份");
    return;
  }
  pendingSupport.value = support;
  confirmVoteOpen.value = true;
}

async function confirmVote() {
  if (!proposal.value || !pendingSupport.value) return;
  busy.value = true;
  try {
    const res = await repository.vote(proposal.value.id, pendingSupport.value);
    confirmVoteOpen.value = false;
    pendingSupport.value = null;
    if (res.ok) await load();
  } finally {
    busy.value = false;
  }
}

function askExecute() {
  if (!wallet.isAuthenticated) {
    wallet.openModal(route.fullPath);
    return;
  }
  confirmExecuteOpen.value = true;
}

async function confirmExecute() {
  if (!proposal.value) return;
  busy.value = true;
  try {
    const res = await repository.executeProposal(proposal.value);
    confirmExecuteOpen.value = false;
    if (res.ok) await load();
  } finally {
    busy.value = false;
  }
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label + "已复制", shortHash(text, 6));
  } catch {
    toast.info(label, text);
  }
}

function supportTone(support: string): string {
  return support === "for" ? "tone-lime" : support === "against" ? "tone-danger" : "tone-neutral";
}
</script>

<template>
  <div class="container page">
    <div class="breadcrumb">
      <RouterLink to="/dao" class="back-link"><AppIcon name="arrow-left" :size="15" /> 返回 DAO 治理</RouterLink>
      <span v-if="proposal" class="mono muted">提案 #{{ proposal.id }}</span>
    </div>

    <div v-if="loading" class="stack">
      <div class="card card-pad"><div class="skeleton" style="width: 70%; height: 40px" /><div class="skeleton mt-16" style="width: 100%; height: 90px" /></div>
      <div class="proposal-grid">
        <div class="card card-pad"><div class="skeleton" style="width: 100%; height: 280px" /></div>
        <div class="card card-pad"><div class="skeleton" style="width: 100%; height: 280px" /></div>
      </div>
    </div>

    <EmptyState v-else-if="error || !proposal" icon="alert-circle" title="提案不存在或加载失败" :description="error">
      <RouterLink to="/dao" class="btn btn-primary btn-sm">返回 DAO 治理</RouterLink>
    </EmptyState>

    <template v-else>
      <section class="card proposal-header">
        <div class="proposal-header-main">
          <div class="row row-wrap">
            <span class="proposal-id mono">PROPOSAL #{{ proposal.id }}</span>
            <ProposalStateBadge :state="proposal.state" />
            <span v-if="proposal.dispute" class="badge tone-danger badge-dot">争议仲裁提案</span>
          </div>
          <h1 class="proposal-title">{{ proposal.title }}</h1>
          <div class="header-meta">
            <span class="row"><AppIcon name="user" :size="14" /> 提案人 <AddressChip :address="proposal.proposer" /></span>
            <span><AppIcon name="calendar" :size="14" /> {{ formatDateTime(proposal.createdAt) }}</span>
            <span class="mono">快照区块 #{{ proposal.snapshotBlock }}</span>
            <span class="mono">截止区块 #{{ proposal.deadlineBlock }}</span>
          </div>
        </div>
        <div class="header-vote-box">
          <span>法定票数达标</span>
          <strong class="nums">{{ voteNumbers.quorumPct.toFixed(1) }}%</strong>
          <div class="progress"><div class="progress-bar" :class="{ lime: voteNumbers.quorumPct >= 100 }" :style="{ width: voteNumbers.quorumPct + '%' }" /></div>
        </div>
      </section>

      <div class="proposal-grid mt-24">
        <div class="proposal-main stack">
          <section class="card card-pad">
            <h2 class="block-title">提案说明</h2>
            <p class="description-text">{{ proposal.description }}</p>
          </section>

          <section v-if="proposal.dispute" class="card card-pad dispute-card">
            <div class="between">
              <h2 class="block-title">争议仲裁结算</h2>
              <span v-if="linkedTask" class="row"><StatusBadge :status="linkedTask.chainStatus" /></span>
            </div>
            <div v-if="linkedTask" class="dispute-task">
              <div class="dispute-task-main">
                <span class="small muted">关联任务 #{{ linkedTask.id }} · 链上任务 #{{ linkedTask.chainTaskId }}</span>
                <h3>{{ linkedTask.title }}</h3>
                <p class="small muted">{{ linkedTask.description }}</p>
                <RouterLink :to="'/tasks/' + linkedTask.id" class="link-arrow small">查看任务详情 <AppIcon name="arrow-right" :size="14" /></RouterLink>
              </div>
              <div v-if="resolution" class="split-visual">
                <div class="split-row worker">
                  <div>
                    <span>开发者获得 {{ (resolution.bps / 100).toFixed(0) }}%</span>
                    <strong class="nums">{{ formatToken(resolution.worker, 6, 2) }} <small>mUSDC</small></strong>
                  </div>
                  <span class="split-badge">workerBps {{ resolution.bps }}</span>
                </div>
                <div class="split-row publisher">
                  <div>
                    <span>发布者退回 {{ (100 - resolution.bps / 100).toFixed(0) }}%</span>
                    <strong class="nums">{{ formatToken(resolution.refund, 6, 2) }} <small>mUSDC</small></strong>
                  </div>
                  <span class="split-badge">退款</span>
                </div>
                <div class="split-track">
                  <span class="split-worker" :style="{ width: resolution.bps / 100 + '%' }" />
                  <span class="split-publisher" :style="{ width: 100 - resolution.bps / 100 + '%' }" />
                </div>
              </div>
            </div>
            <div v-else class="dispute-task">
              <p class="small muted">关联链上任务 #{{ proposal.dispute.taskId }}，建议开发者分配比例 {{ (proposal.dispute.workerBps / 100).toFixed(0) }}%。执行提案后由后端同步 DisputeResolved 事件。</p>
            </div>
          </section>

          <section class="card card-pad">
            <div class="between">
              <h2 class="block-title">投票结果</h2>
              <span class="chip"><AppIcon name="landmark" :size="13" /> 票权来自快照</span>
            </div>
            <div class="tally-grid mt-12">
              <div class="tally-chart">
                <DataChart :option="donutOption" :height="230" aria-label="提案投票分布" />
              </div>
              <div class="tally-stats">
                <div class="tally-row">
                  <span class="tally-name"><i class="dot for" /> 支持</span>
                  <strong class="nums">{{ formatToken(proposal.forVotes, 18, 0, true) }}</strong>
                  <span class="tally-pct">{{ voteNumbers.forPct.toFixed(1) }}%</span>
                </div>
                <div class="tally-row">
                  <span class="tally-name"><i class="dot against" /> 反对</span>
                  <strong class="nums">{{ formatToken(proposal.againstVotes, 18, 0, true) }}</strong>
                  <span class="tally-pct">{{ voteNumbers.againstPct.toFixed(1) }}%</span>
                </div>
                <div class="tally-row">
                  <span class="tally-name"><i class="dot abstain" /> 弃权</span>
                  <strong class="nums">{{ formatToken(proposal.abstainVotes, 18, 0, true) }}</strong>
                  <span class="tally-pct">{{ voteNumbers.abstainPct.toFixed(1) }}%</span>
                </div>
                <hr class="divider" />
                <div class="tally-quorum">
                  <div class="between small"><span class="muted">法定票数（4%）</span><strong class="mono">{{ formatToken(proposal.quorum, 18, 0, true) }}</strong></div>
                  <div class="progress mt-8"><div class="progress-bar" :class="{ lime: voteNumbers.quorumPct >= 100 }" :style="{ width: voteNumbers.quorumPct + '%' }" /></div>
                </div>
              </div>
            </div>
          </section>

          <section class="card card-pad">
            <h2 class="block-title">执行参数</h2>
            <div class="calldata-list">
              <div v-for="(target, i) in proposal.targets" :key="i" class="calldata-row">
                <div class="calldata-head">
                  <span class="small muted">调用 {{ i + 1 }} · value {{ proposal.values[i] || "0" }} wei</span>
                  <a class="link mono small" :href="ETHERSCAN_BASE + '/address/' + target" target="_blank" rel="noopener noreferrer">{{ shortAddress(target, 6, 4) }} ↗</a>
                </div>
                <code class="calldata-code">{{ proposal.calldatas[i] || "0x" }}</code>
              </div>
            </div>
            <div class="hash-row mt-12">
              <span class="small muted">descriptionHash</span>
              <button type="button" class="hash-value mono" @click="copyText(proposal.descriptionHash, 'descriptionHash')">
                {{ proposal.descriptionHash.slice(0, 22) }}…{{ proposal.descriptionHash.slice(-10) }} <AppIcon name="copy" :size="12" />
              </button>
            </div>
          </section>

          <section class="card card-pad">
            <div class="between">
              <h2 class="block-title">投票记录</h2>
              <span class="badge tone-neutral">{{ proposal.votes.length }} 票</span>
            </div>
            <div v-if="proposal.votes.length" class="table-wrap mt-12">
              <table class="data-table">
                <thead><tr><th>投票人</th><th>选择</th><th class="num">票权（BOUNTY）</th><th>交易哈希</th><th>时间</th></tr></thead>
                <tbody>
                  <tr v-for="v in proposal.votes" :key="v.voter + v.txHash">
                    <td><AddressChip :address="v.voter" /></td>
                    <td><span class="badge" :class="supportTone(v.support)">{{ VOTE_LABEL[v.support] }}</span></td>
                    <td class="num mono">{{ formatToken(v.weight, 18, 0, true) }}</td>
                    <td><TxHash :hash="v.txHash" :link="!app.isDemo" /></td>
                    <td class="small muted nowrap">{{ formatDateTimeShort(v.time) }} · {{ formatRelative(v.time) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <EmptyState v-else icon="bar-chart" title="还没有投票记录" description="提案进入投票期后，BOUNTY 持有者的投票会显示在这里。" />
          </section>
        </div>

        <aside class="proposal-side stack">
          <section class="card card-pad vote-panel">
            <div class="between">
              <h2 class="block-title">参与投票</h2>
              <ProposalStateBadge :state="proposal.state" />
            </div>
            <div class="power-box">
              <span>当前投票权</span>
              <strong class="nums">{{ formatToken(voting.votes, 18, 2) }} <small>BOUNTY</small></strong>
              <div class="power-delegate">
                <AppIcon name="user" :size="13" />
                <span>{{ voting.delegate ? "委托给 " + shortAddress(voting.delegate) : wallet.isAuthenticated ? "未委托" : "未连接钱包" }}</span>
              </div>
            </div>

            <template v-if="proposal.state === 'Active'">
              <template v-if="!wallet.isAuthenticated">
                <p class="action-hint">连接钱包或选择演示身份“周予”参与投票。</p>
                <button type="button" class="btn btn-primary btn-block" @click="wallet.openModal(route.fullPath)"><AppIcon name="wallet" :size="16" /> 连接钱包后投票</button>
              </template>
              <template v-else-if="hasVoted">
                <div class="voted-box">
                  <AppIcon name="check-circle" :size="20" />
                  <div>
                    <strong>你已投票：{{ VOTE_LABEL[hasVoted] }}</strong>
                    <p>投票记录已写入 Governor，不能修改。</p>
                  </div>
                </div>
              </template>
              <template v-else>
                <div class="vote-buttons">
                  <button type="button" class="btn btn-accent btn-block" :disabled="!canVote" @click="chooseVote('for')"><AppIcon name="check" :size="16" /> 支持</button>
                  <button type="button" class="btn btn-primary btn-block" :disabled="!canVote" @click="chooseVote('against')"><AppIcon name="x" :size="16" /> 反对</button>
                  <button type="button" class="btn btn-ghost btn-block" :disabled="!canVote" @click="chooseVote('abstain')">弃权</button>
                </div>
                <p v-if="votingPower <= 0n" class="action-hint">当前地址没有可用投票权，请先在 DAO 页面委托给自己，或切换为“周予”。</p>
                <p v-else class="action-hint">本次投票将使用 {{ formatToken(voting.votes, 18, 2) }} BOUNTY 的快照票权。</p>
              </template>
            </template>

            <template v-else-if="proposal.state === 'Succeeded' || proposal.state === 'Queued'">
              <div class="ready-box"><AppIcon name="check-circle" :size="19" /><span>提案已通过，等待执行链上结算。</span></div>
              <button type="button" class="btn btn-accent btn-lg btn-block" :disabled="busy" @click="askExecute">
                <AppIcon :name="busy ? 'loader' : 'scale'" :size="17" :spin="busy" /> {{ busy ? "正在执行…" : "执行提案" }}
              </button>
              <p class="action-hint">执行会沿用原始 targets、values、calldatas 与 descriptionHash，并结算关联争议任务。</p>
            </template>

            <template v-else-if="proposal.state === 'Executed'">
              <div class="voted-box success">
                <AppIcon name="check-circle" :size="20" />
                <div>
                  <strong>提案已执行</strong>
                  <p>Governor 已调用目标合约完成结算，后端同步事件后任务状态更新为已仲裁结算。</p>
                </div>
              </div>
            </template>

            <template v-else>
              <div class="voted-box neutral">
                <AppIcon name="info" :size="20" />
                <div>
                  <strong>{{ PROPOSAL_STATE_META[proposal.state].label }}</strong>
                  <p>{{ stateNote }}</p>
                </div>
              </div>
            </template>
          </section>

          <section class="card card-pad">
            <h2 class="block-title">提案信息</h2>
            <dl class="info-list">
              <div><dt>提案 ID</dt><dd class="mono">#{{ proposal.id }}</dd></div>
              <div><dt>提案人</dt><dd><AddressChip :address="proposal.proposer" compact /></dd></div>
              <div><dt>快照区块</dt><dd class="mono">#{{ proposal.snapshotBlock }}</dd></div>
              <div><dt>截止区块</dt><dd class="mono">#{{ proposal.deadlineBlock }}</dd></div>
              <div><dt>法定票数</dt><dd class="mono">{{ formatToken(proposal.quorum, 18, 0, true) }} BOUNTY</dd></div>
              <div><dt>Governor 合约</dt><dd><a class="link mono" :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.BountyGovernor" target="_blank" rel="noopener noreferrer">{{ shortAddress(CONTRACTS.BountyGovernor) }} ↗</a></dd></div>
            </dl>
          </section>
        </aside>
      </div>

      <UiModal v-model="confirmVoteOpen" size="sm" title="确认投票">
        <p class="confirm-text" v-if="pendingSupport && proposal">
          你将使用 <strong>{{ formatToken(voting.votes, 18, 2) }} BOUNTY</strong> 票权，对提案 #{{ proposal.id }} 投出
          <strong>「{{ VOTE_LABEL[pendingSupport] }}」</strong>票。投票写入 Governor 后不可更改。
        </p>
        <template #footer>
          <button type="button" class="btn btn-ghost" :disabled="busy" @click="confirmVoteOpen = false">返回</button>
          <button type="button" class="btn btn-accent" :disabled="busy" @click="confirmVote">
            <AppIcon :name="busy ? 'loader' : 'check'" :size="15" :spin="busy" /> 确认投票
          </button>
        </template>
      </UiModal>

      <UiModal v-model="confirmExecuteOpen" size="sm" title="确认执行提案">
        <p class="confirm-text" v-if="proposal">
          执行提案 #{{ proposal.id }} 后，Governor 将调用目标合约。{{ proposal.dispute && resolution ? "本次仲裁会将赏金的 " + (resolution.bps / 100).toFixed(0) + "% 支付给开发者、" + (100 - resolution.bps / 100).toFixed(0) + "% 退还给发布者。" : "" }}
        </p>
        <template #footer>
          <button type="button" class="btn btn-ghost" :disabled="busy" @click="confirmExecuteOpen = false">返回</button>
          <button type="button" class="btn btn-accent" :disabled="busy" @click="confirmExecute">
            <AppIcon :name="busy ? 'loader' : 'scale'" :size="15" :spin="busy" /> 确认执行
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
.proposal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 28px;
  padding: 26px;
  flex-wrap: wrap;
}
.proposal-header-main {
  flex: 1;
  min-width: 260px;
}
.proposal-id {
  font-size: 11px;
  color: var(--ink-3);
}
.proposal-title {
  margin-top: 10px;
  font-size: 29px;
  line-height: 1.3;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.header-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 14px;
  font-size: 12px;
  color: var(--ink-3);
}
.header-meta > span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.header-vote-box {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 190px;
  padding: 14px 16px;
  border-radius: 9px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.header-vote-box span {
  font-size: 11px;
  color: var(--ink-3);
}
.header-vote-box strong {
  font-size: 26px;
  font-weight: 600;
  line-height: 1.15;
}
.proposal-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 20px;
  align-items: start;
}
.proposal-main,
.proposal-side {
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
.dispute-card {
  border-color: #F2D2D2;
}
.dispute-task {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dispute-task-main h3 {
  margin-top: 4px;
  font-size: 17px;
  font-weight: 600;
}
.dispute-task-main p {
  margin: 5px 0 8px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.split-visual {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: 9px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.split-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.split-row > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.split-row span {
  font-size: 11px;
  color: var(--ink-3);
}
.split-row strong {
  font-size: 19px;
  font-weight: 600;
}
.split-row small {
  font-size: 10px;
  color: var(--ink-3);
  font-weight: 400;
}
.split-badge {
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 10px !important;
  color: var(--ink-2) !important;
  flex: none;
}
.split-track {
  display: flex;
  height: 9px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--surface-3);
}
.split-worker {
  background: var(--lime-strong);
}
.split-publisher {
  background: var(--ink);
}
.tally-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  gap: 18px;
  align-items: center;
}
.tally-stats {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tally-row {
  display: grid;
  grid-template-columns: 1fr auto 62px;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 7px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 13px;
}
.tally-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-2);
}
.tally-row strong {
  font-weight: 600;
}
.tally-pct {
  text-align: right;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-3);
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
}
.dot.for {
  background: var(--lime-strong);
}
.dot.against {
  background: var(--ink);
}
.dot.abstain {
  background: #C7C9C4;
}
.tally-quorum {
  padding-top: 2px;
}
.calldata-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.calldata-row {
  padding: 11px 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.calldata-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.calldata-code {
  display: block;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-2);
  word-break: break-all;
  line-height: 1.55;
  max-height: 64px;
  overflow: hidden;
}
.hash-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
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
.vote-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  position: sticky;
  top: 84px;
}
.vote-panel .block-title {
  margin-bottom: 0;
}
.power-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px;
  border-radius: 9px;
  background: var(--black-2);
  color: #fff;
}
.power-box > span {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}
.power-box strong {
  font-size: 24px;
  font-weight: 600;
  color: var(--lime-bright);
}
.power-box small {
  font-size: 11px;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.5);
}
.power-delegate {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.52);
}
.vote-buttons {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.action-hint {
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
}
.voted-box,
.ready-box {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 12px;
  border-radius: 8px;
  background: var(--lime-soft);
  border: 1px solid #D7EFA7;
  color: var(--lime-ink);
}
.voted-box strong {
  font-size: 13px;
  font-weight: 600;
}
.voted-box p {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: #40551A;
}
.voted-box.success {
  background: var(--success-soft);
  border-color: #C5E8D0;
  color: var(--success);
}
.voted-box.success p {
  color: var(--success);
}
.voted-box.neutral,
.ready-box {
  background: var(--surface-2);
  border-color: var(--line);
  color: var(--ink-2);
}
.ready-box {
  align-items: center;
  font-size: 12px;
}
.info-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 0;
}
.info-list > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
}
.info-list dt {
  color: var(--ink-3);
}
.info-list dd {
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
@media (max-width: 1020px) {
  .proposal-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .vote-panel {
    position: static;
  }
  .proposal-side {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
}
@media (max-width: 720px) {
  .proposal-header {
    padding: 18px;
  }
  .proposal-title {
    font-size: 22px;
  }
  .proposal-side {
    grid-template-columns: minmax(0, 1fr);
  }
  .tally-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .header-vote-box {
    width: 100%;
    min-width: 0;
  }
}
</style>
