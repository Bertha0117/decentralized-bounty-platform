<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppIcon from "@/components/AppIcon.vue";
import FilePicker, { type PickedFile } from "@/components/FilePicker.vue";
import PageHeader from "@/components/PageHeader.vue";
import TxHash from "@/components/TxHash.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { repository } from "@/services/repository";
import { useAppStore } from "@/stores/app";
import { useDemoStore } from "@/stores/demo";
import { useToastStore } from "@/stores/toast";
import { useWalletStore } from "@/stores/wallet";
import type { Task, TaskCategory, TaskDraftInput } from "@/types";
import {
  formatDateTime,
  formatRelative,
  formatToken,
  inputDateTimeToUnix,
  parseToken,
  shortAddress,
  unixToInputDateTime,
} from "@/utils/format";

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const wallet = useWalletStore();
const demo = useDemoStore();
const toast = useToastStore();

const step = ref<1 | 2 | 3>(1);
const submitting = ref(false);
const editingId = ref<number | null>(null);
const drafts = ref<Task[]>([]);
const resultTask = ref<Task | null>(null);
const resultTx = ref<{ txHash: string; blockNumber: number; taskId?: number } | null>(null);
const error = ref("");

const form = reactive({
  title: "",
  description: "",
  category: "DEVELOPMENT" as TaskCategory,
  bounty: "120",
  deadlineInput: unixToInputDateTime(Math.floor(Date.now() / 1000) + 7 * 86400),
  acceptanceCriteria: "",
});
const files = ref<PickedFile[]>([]);

const deadlineUnix = computed(() => inputDateTimeToUnix(form.deadlineInput));
const bountyMinimal = computed(() => {
  try {
    return parseToken(form.bounty, 6).toString();
  } catch {
    return "0";
  }
});
const balanceText = computed(() => {
  if (!wallet.address) return "—";
  if (app.mode === "demo") {
    return formatToken(demo.balanceOf(wallet.address).musdc, 6, 2);
  }
  return "以钱包链上余额为准";
});
const enoughBalance = computed(() => {
  if (app.mode !== "demo" || !wallet.address) return true;
  try {
    return BigInt(demo.balanceOf(wallet.address).musdc) >= parseToken(form.bounty, 6);
  } catch {
    return false;
  }
});

const categoryLabel = computed(() => {
  const map: Record<string, string> = { DEVELOPMENT: "开发", DESIGN: "设计", WRITING: "写作", OTHER: "其他" };
  return map[form.category] || form.category;
});

async function loadDrafts() {
  try {
    drafts.value = await repository.getDrafts();
  } catch {
    drafts.value = [];
  }
}

function fillForm(task: Task) {
  editingId.value = task.id;
  form.title = task.title;
  form.description = task.description;
  form.category = task.category;
  form.bounty = formatToken(task.bountyAmount, 6, 6, true).replace(/,/g, "");
  form.deadlineInput = unixToInputDateTime(task.deadline);
  form.acceptanceCriteria = task.acceptanceCriteria;
  files.value = (task.attachmentFiles || []).map((f) => ({ id: f.id, name: f.name, size: f.size }));
  step.value = 1;
  error.value = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function clearForm() {
  editingId.value = null;
  form.title = "";
  form.description = "";
  form.category = "DEVELOPMENT";
  form.bounty = "120";
  form.deadlineInput = unixToInputDateTime(Math.floor(Date.now() / 1000) + 7 * 86400);
  form.acceptanceCriteria = "";
  files.value = [];
  error.value = "";
  resultTask.value = null;
  resultTx.value = null;
  step.value = 1;
}

function validate(): boolean {
  error.value = "";
  if (!form.title.trim()) return (error.value = "请填写任务标题"), false;
  if (form.title.trim().length > 100) return (error.value = "任务标题最多 100 个字"), false;
  if (form.description.trim().length < 20) return (error.value = "任务描述至少写 20 个字，说明背景、目标与交付范围"), false;
  if (form.acceptanceCriteria.trim().length < 10) return (error.value = "验收标准至少写 10 个字，便于后续验收与争议仲裁"), false;
  let amount = 0n;
  try {
    amount = parseToken(form.bounty, 6);
  } catch {
    return (error.value = "赏金金额格式不正确"), false;
  }
  if (amount <= 0n) return (error.value = "赏金金额必须大于 0"), false;
  if (deadlineUnix.value <= Math.floor(Date.now() / 1000)) return (error.value = "截止时间必须晚于当前时间"), false;
  if (!enoughBalance.value) return (error.value = "mUSDC 余额不足，无法托管该笔赏金（演示身份余额：" + balanceText.value + " mUSDC）"), false;
  return true;
}

function toInput(): TaskDraftInput {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    category: form.category,
    bountyAmount: bountyMinimal.value,
    deadline: deadlineUnix.value,
    acceptanceCriteria: form.acceptanceCriteria.trim(),
    attachmentIds: files.value.map((f) => f.id),
    attachmentFiles: files.value.map((f) => ({ id: f.id, name: f.name, size: f.size })),
  };
}

function goNext() {
  if (validate()) {
    step.value = 2;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

async function saveDraft() {
  if (!form.title.trim()) {
    error.value = "至少先填写任务标题再保存草稿";
    return;
  }
  try {
    const task = await repository.saveDraft(toInput(), editingId.value ?? undefined);
    editingId.value = task.id;
    await loadDrafts();
    toast.success("草稿已保存", "草稿 #" + task.id + " · " + task.title);
  } catch (e) {
    toast.error("保存草稿失败", e instanceof Error ? e.message : String(e));
  }
}

async function publish() {
  if (!validate()) {
    step.value = 1;
    return;
  }
  submitting.value = true;
  try {
    const res = await repository.publishTask(toInput(), editingId.value ?? undefined);
    if (res.ok) {
      const outcome = res.result as { taskId?: number; txHash: string; blockNumber: number } | undefined;
      resultTx.value = outcome ? { txHash: outcome.txHash, blockNumber: outcome.blockNumber, taskId: outcome.taskId } : null;
      if (outcome?.taskId) {
        resultTask.value = await repository.getTaskById(outcome.taskId).catch(() => null);
      }
      step.value = 3;
      editingId.value = null;
      await loadDrafts();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  } finally {
    submitting.value = false;
  }
}

async function continueDraft(task: Task) {
  try {
    const fresh = await repository.getTaskById(task.id);
    fillForm(fresh);
  } catch {
    fillForm(task);
  }
}

watch(
  () => route.query.draft,
  async (id) => {
    if (id) {
      try {
        const task = await repository.getTaskById(Number(id));
        fillForm(task);
      } catch {
        toast.error("无法读取草稿", "草稿 #" + id + " 不存在或无权访问");
      }
    }
  }
);

onMounted(async () => {
  await loadDrafts();
  if (route.query.draft) {
    const id = Number(route.query.draft);
    const found = drafts.value.find((t) => t.id === id);
    if (found) await continueDraft(found);
  }
});
</script>

<template>
  <div class="container page">
    <PageHeader
      eyebrow="NEW BOUNTY TASK"
      title="发布任务"
      description="填写任务需求并托管 mUSDC 赏金。任务草稿保存在后端，确认后由钱包调用 MockUSDC.approve 与 BountyEscrow.createTask。"
    >
      <template #actions>
        <span class="chip"><AppIcon name="wallet" :size="14" /> {{ wallet.displayName }} · {{ wallet.roleLabel }}</span>
        <button type="button" class="btn btn-ghost" @click="clearForm"><AppIcon name="plus" :size="15" /> 新建任务</button>
      </template>
    </PageHeader>

    <div class="publish-layout">
      <div class="wizard-main">
        <ol class="stepper">
          <li class="step" :class="{ active: step === 1, done: step > 1 }">
            <span class="step-no"><AppIcon v-if="step > 1" name="check" :size="13" :stroke-width="3" /><template v-else>1</template></span>
            <span class="step-text"><strong>填写需求</strong><small>描述、赏金、截止时间与验收标准</small></span>
          </li>
          <li class="step-line" :class="{ done: step > 1 }" />
          <li class="step" :class="{ active: step === 2, done: step > 2 }">
            <span class="step-no"><AppIcon v-if="step > 2" name="check" :size="13" :stroke-width="3" /><template v-else>2</template></span>
            <span class="step-text"><strong>确认与授权</strong><small>授权 mUSDC 并调用 createTask</small></span>
          </li>
          <li class="step-line" :class="{ done: step > 2 }" />
          <li class="step" :class="{ active: step === 3, done: step === 3 }">
            <span class="step-no">3</span>
            <span class="step-text"><strong>上链发布</strong><small>等待确认并进入任务大厅</small></span>
          </li>
        </ol>

        <section v-if="step === 1" class="card card-pad wizard-card">
          <div class="wizard-head">
            <div>
              <h2>任务信息</h2>
              <p>标题、描述与验收标准会保存到后端 MySQL；赏金金额与截止时间会写入 BountyEscrow。</p>
            </div>
            <span v-if="editingId" class="badge tone-warning">正在编辑草稿 #{{ editingId }}</span>
          </div>

          <div class="form-grid">
            <div class="field span-2">
              <label class="label" for="pub-title">任务标题 <span class="hint">{{ form.title.length }} / 100</span></label>
              <input id="pub-title" v-model="form.title" class="input" maxlength="100" placeholder="例如：开发基于 Solidity 的链上投票合约" />
            </div>

            <div class="field">
              <label class="label" for="pub-category">任务类型</label>
              <select id="pub-category" v-model="form.category" class="select">
                <option value="DEVELOPMENT">开发</option>
                <option value="DESIGN">设计</option>
                <option value="WRITING">写作</option>
                <option value="OTHER">其他</option>
              </select>
            </div>

            <div class="field">
              <label class="label" for="pub-bounty">
                赏金金额
                <span class="hint">可用余额：{{ balanceText }} mUSDC</span>
              </label>
              <div class="input-group">
                <input id="pub-bounty" v-model="form.bounty" class="input" inputmode="decimal" placeholder="120" />
                <span class="input-suffix">mUSDC</span>
              </div>
              <span v-if="!enoughBalance" class="error-text">余额不足；切换拥有更多 mUSDC 的演示身份，或调低赏金。</span>
            </div>

            <div class="field span-2">
              <label class="label" for="pub-deadline">截止时间 <span class="hint">链上使用 Unix 秒；建议至少晚于当前时间 1 小时</span></label>
              <input id="pub-deadline" v-model="form.deadlineInput" class="input" type="datetime-local" />
            </div>

            <div class="field span-2">
              <label class="label" for="pub-desc">任务详细描述 <span class="hint">{{ form.description.length }} / 20000</span></label>
              <textarea id="pub-desc" v-model="form.description" class="textarea" rows="5" maxlength="20000" placeholder="说明任务背景、目标、交付范围、参考材料与注意事项……" />
            </div>

            <div class="field span-2">
              <label class="label" for="pub-accept">验收标准 <span class="hint">每行一条，验收和 DAO 仲裁都会对照</span></label>
              <textarea id="pub-accept" v-model="form.acceptanceCriteria" class="textarea" rows="4" maxlength="10000" placeholder="1. 实现提案、投票、执行三阶段状态机&#10;2. 提供单元测试，覆盖核心分支&#10;3. 提交源码仓库与演示说明" />
            </div>

            <div class="field span-2">
              <span class="label">任务附件或参考资料 <span class="hint">最多 10 个</span></span>
              <FilePicker v-model="files" hint="上传需求文档、原型图、参考资料；单个文件不超过 10 MiB" />
            </div>
          </div>

          <p v-if="error" class="form-error" role="alert"><AppIcon name="alert-circle" :size="15" /> {{ error }}</p>

          <div class="wizard-actions">
            <button type="button" class="btn btn-ghost" @click="saveDraft"><AppIcon name="file" :size="15" /> 保存草稿</button>
            <button type="button" class="btn btn-primary btn-lg" @click="goNext">下一步：确认与授权 <AppIcon name="arrow-right" :size="16" /></button>
          </div>
        </section>

        <section v-else-if="step === 2" class="card card-pad wizard-card">
          <div class="wizard-head">
            <div>
              <h2>确认任务并托管赏金</h2>
              <p>请核对以下内容。点击确认后会依次请求 mUSDC 授权与 createTask 交易签名。</p>
            </div>
            <span class="badge tone-dark">{{ categoryLabel }}</span>
          </div>

          <div class="review-head">
            <div>
              <h3>{{ form.title }}</h3>
              <p class="review-meta">
                <span><AppIcon name="calendar" :size="14" /> 截止 {{ formatDateTime(deadlineUnix) }}</span>
                <span><AppIcon name="user" :size="14" /> {{ wallet.displayName }}</span>
              </p>
            </div>
            <div class="review-reward">
              <span>托管赏金</span>
              <strong class="nums">{{ formatToken(bountyMinimal, 6, 2) }} <small>mUSDC</small></strong>
            </div>
          </div>

          <div class="review-grid">
            <div class="review-block">
              <span class="review-label">任务描述</span>
              <p class="description-text">{{ form.description }}</p>
            </div>
            <div class="review-block">
              <span class="review-label">验收标准</span>
              <p class="description-text">{{ form.acceptanceCriteria }}</p>
            </div>
            <div class="review-block">
              <span class="review-label">附件（{{ files.length }}）</span>
              <div v-if="files.length" class="review-files">
                <span v-for="f in files" :key="f.id" class="chip"><AppIcon name="paperclip" :size="12" /> {{ f.name }}</span>
              </div>
              <p v-else class="muted small">未添加附件</p>
            </div>
          </div>

          <div class="flow-preview">
            <div class="flow-preview-step">
              <span class="fp-no">1</span>
              <div><strong>保存草稿与 metadataId</strong><p>后端生成唯一 bytes32 metadataId，并返回数据库 taskId。</p></div>
            </div>
            <div class="flow-preview-step">
              <span class="fp-no">2</span>
              <div><strong>MockUSDC.approve(BountyEscrow, {{ formatToken(bountyMinimal, 6, 2, true) }})</strong><p>授权托管合约划转赏金，代币授权不计入任务业务交易表。</p></div>
            </div>
            <div class="flow-preview-step">
              <span class="fp-no">3</span>
              <div><strong>BountyEscrow.createTask(metadataId, bounty, deadline)</strong><p>赏金进入托管并使任务出现在任务大厅；前端登记 CREATE 交易并等待确认。</p></div>
            </div>
          </div>

          <p v-if="error" class="form-error" role="alert"><AppIcon name="alert-circle" :size="15" /> {{ error }}</p>

          <div class="wizard-actions">
            <button type="button" class="btn btn-ghost" :disabled="submitting" @click="step = 1"><AppIcon name="arrow-left" :size="15" /> 返回修改</button>
            <button type="button" class="btn btn-accent btn-lg" :disabled="submitting" @click="publish">
              <AppIcon :name="submitting ? 'loader' : 'rocket'" :size="17" :spin="submitting" />
              {{ submitting ? "正在处理交易…" : "确认并授权发布" }}
            </button>
          </div>
        </section>

        <section v-else class="card card-pad wizard-card success-card">
          <span class="success-icon"><AppIcon name="check" :size="32" :stroke-width="2.5" /></span>
          <span class="eyebrow">TASK PUBLISHED</span>
          <h2>任务已发布到链上</h2>
          <p class="success-desc">
            {{ resultTask?.title || form.title }} 已完成赏金托管并进入任务大厅
            {{ app.mode === "demo" ? "（演示模式：交易由本地模拟生成）" : "" }}。
          </p>

          <div class="success-grid">
            <div class="success-cell">
              <span>数据库 taskId</span>
              <strong class="mono">#{{ resultTask?.id ?? resultTx?.taskId ?? "—" }}</strong>
            </div>
            <div class="success-cell">
              <span>链上 chainTaskId</span>
              <strong class="mono">#{{ resultTask?.chainTaskId ?? "确认中" }}</strong>
            </div>
            <div class="success-cell">
              <span>托管赏金</span>
              <strong class="nums">{{ formatToken(resultTask?.bountyAmount || bountyMinimal, 6, 2) }} <small>mUSDC</small></strong>
            </div>
            <div class="success-cell">
              <span>交易哈希</span>
              <TxHash v-if="resultTx?.txHash" :hash="resultTx.txHash" :link="!app.isDemo" />
              <span v-else class="muted">等待确认</span>
            </div>
          </div>

          <div class="success-actions">
            <RouterLink v-if="resultTask" :to="'/tasks/' + resultTask.id" class="btn btn-primary btn-lg">
              查看任务详情 <AppIcon name="arrow-right" :size="16" />
            </RouterLink>
            <button type="button" class="btn btn-accent btn-lg" @click="clearForm"><AppIcon name="plus" :size="16" /> 再发布一个任务</button>
            <RouterLink to="/tasks" class="btn btn-ghost btn-lg">返回任务大厅</RouterLink>
          </div>
        </section>
      </div>

      <aside class="wizard-side stack">
        <section class="card card-pad">
          <h3 class="side-title"><AppIcon name="shield-check" :size="16" /> 发布后会发生什么</h3>
          <ol class="side-steps">
            <li><span class="mono">01</span><div><strong>赏金锁定</strong><p>mUSDC 转入 BountyEscrow，发布者与领取者都不能单方面取走。</p></div></li>
            <li><span class="mono">02</span><div><strong>出现在任务大厅</strong><p>后端监听 TaskCreated，确认 3 个区块后更新任务索引与列表。</p></div></li>
            <li><span class="mono">03</span><div><strong>领取与交付</strong><p>开发者领取并提交成果；3 天审核期内任一方可发起争议。</p></div></li>
            <li><span class="mono">04</span><div><strong>验收或仲裁</strong><p>验收通过则支付赏金；争议则由 BOUNTY 持有者投票仲裁。</p></div></li>
          </ol>
        </section>

        <section class="card card-pad">
          <div class="between">
            <h3 class="side-title"><AppIcon name="file" :size="16" /> 我的草稿</h3>
            <span class="badge tone-neutral">{{ drafts.length }}</span>
          </div>
          <div v-if="drafts.length" class="draft-list">
            <button v-for="d in drafts" :key="d.id" type="button" class="draft-item" :class="{ active: editingId === d.id }" @click="continueDraft(d)">
              <span class="draft-icon"><AppIcon name="file" :size="15" /></span>
              <span class="draft-body">
                <strong>{{ d.title }}</strong>
                <span>{{ formatToken(d.bountyAmount, 6, 0, true) }} mUSDC · v{{ d.version }} · {{ formatRelative(d.updatedAt) }}</span>
              </span>
              <AppIcon name="chevron-right" :size="15" />
            </button>
          </div>
          <p v-else class="muted small">还没有草稿。填写任务信息后点击“保存草稿”，可稍后继续编辑。</p>
        </section>

        <section class="card card-pad">
          <h3 class="side-title"><AppIcon name="hexagon" :size="16" /> 合约与代币</h3>
          <div class="contract-list">
            <div><span>托管合约</span><a class="mono link" :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.BountyEscrow" target="_blank" rel="noopener noreferrer">{{ shortAddress(CONTRACTS.BountyEscrow, 6, 4) }} ↗</a></div>
            <div><span>赏金代币</span><span class="mono">mUSDC · 6 位精度</span></div>
            <div><span>网络</span><span class="mono">{{ app.network.networkName }} · {{ app.network.chainId }}</span></div>
          </div>
          <p v-if="app.isDemo" class="demo-tip"><AppIcon name="info" :size="14" /> 当前为演示模式：交易确认与余额变化均在本地模拟，不会发送真实链上交易。</p>
        </section>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.publish-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 22px;
  align-items: start;
}
.wizard-main {
  min-width: 0;
}
.stepper {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  overflow-x: auto;
}
.step {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: var(--ink-3);
}
.step-no {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1.5px solid var(--line-strong);
  background: var(--surface);
  font-size: 12px;
  font-weight: 600;
  flex: none;
}
.step.active {
  color: var(--ink);
}
.step.active .step-no {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--lime-bright);
}
.step.done .step-no {
  background: var(--lime-strong);
  border-color: var(--lime-strong);
  color: #fff;
}
.step-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.step-text strong {
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}
.step-text small {
  font-size: 11px;
  color: var(--ink-3);
  white-space: nowrap;
}
.step-line {
  flex: 1;
  min-width: 20px;
  height: 1px;
  background: var(--line-strong);
}
.step-line.done {
  background: var(--lime-strong);
}
.wizard-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.wizard-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.wizard-head h2 {
  font-size: 19px;
  font-weight: 600;
}
.wizard-head p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
  max-width: 620px;
}
.form-error {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 12px;
  border-radius: 7px;
  background: var(--danger-soft);
  color: #991B1B;
  font-size: 12px;
}
.wizard-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.wizard-actions .btn {
  flex: 0 0 auto;
}
.review-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
  flex-wrap: wrap;
}
.review-head h3 {
  font-size: 18px;
  font-weight: 600;
  line-height: 1.4;
}
.review-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 7px;
  font-size: 12px;
  color: var(--ink-3);
}
.review-meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.review-reward {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.review-reward span {
  font-size: 11px;
  color: var(--ink-3);
}
.review-reward strong {
  font-size: 25px;
  font-weight: 600;
  color: var(--ink);
}
.review-reward small {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-3);
}
.review-grid {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.review-block {
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
}
.review-label {
  display: block;
  margin-bottom: 7px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-3);
}
.description-text {
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.75;
  white-space: pre-line;
}
.review-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.flow-preview {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.flow-preview-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.fp-no {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--ink);
  color: var(--lime-bright);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  flex: none;
}
.flow-preview-step strong {
  font-size: 13px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.flow-preview-step p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.5;
}
.success-card {
  align-items: center;
  text-align: center;
  padding-top: 40px;
  padding-bottom: 40px;
}
.success-icon {
  display: inline-grid;
  place-items: center;
  width: 66px;
  height: 66px;
  border-radius: 18px;
  background: var(--lime);
  color: var(--lime-ink);
  box-shadow: 0 18px 40px rgba(132, 204, 22, 0.28);
}
.success-card h2 {
  font-size: 24px;
  font-weight: 600;
}
.success-desc {
  max-width: 560px;
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.65;
}
.success-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  text-align: left;
}
.success-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
  min-width: 0;
}
.success-cell > span:first-child {
  font-size: 11px;
  color: var(--ink-3);
}
.success-cell strong {
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.success-cell small {
  font-size: 10px;
  color: var(--ink-3);
  font-weight: 400;
}
.success-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 8px;
}
.wizard-side .card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.side-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 600;
}
.side-title .app-icon {
  color: var(--lime-strong);
}
.side-steps {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.side-steps li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.side-steps li > .mono {
  font-size: 10px;
  color: var(--ink-4);
  padding-top: 2px;
  flex: none;
}
.side-steps strong {
  font-size: 12px;
  font-weight: 600;
}
.side-steps p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.55;
}
.draft-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.draft-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--surface);
  text-align: left;
  color: var(--ink-2);
}
.draft-item:hover,
.draft-item.active {
  border-color: var(--ink);
  background: var(--surface-2);
}
.draft-icon {
  color: var(--ink-3);
  flex: none;
}
.draft-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
}
.draft-body strong {
  font-size: 12px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.draft-body span {
  font-size: 11px;
  color: var(--ink-3);
}
.contract-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.contract-list > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.contract-list span:first-child {
  color: var(--ink-3);
}
.demo-tip {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 9px 10px;
  border-radius: 7px;
  background: var(--lime-soft);
  color: var(--lime-ink);
  font-size: 11px;
  line-height: 1.5;
}
@media (max-width: 1020px) {
  .publish-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .wizard-side {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .wizard-side .card:first-child {
    grid-column: 1 / -1;
  }
  .success-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 720px) {
  .stepper {
    align-items: flex-start;
  }
  .step-text small {
    display: none;
  }
  .wizard-side {
    grid-template-columns: minmax(0, 1fr);
  }
  .wizard-actions {
    flex-direction: column-reverse;
  }
  .wizard-actions .btn {
    width: 100%;
  }
  .review-head {
    flex-direction: column;
  }
  .review-reward {
    align-items: flex-start;
  }
  .success-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
