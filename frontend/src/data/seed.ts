import { id as ethersId, keccak256, parseUnits, sha256, toUtf8Bytes } from "ethers";
import { CONTRACTS } from "@/config/network";
import type {
  ActivityPoint,
  DemoBalances,
  DemoFile,
  LiquidityRecord,
  Persona,
  PoolState,
  Proposal,
  StakingHistoryItem,
  StakingPool,
  StakingPosition,
  SwapRecord,
  Task,
  TaskEvent,
  TransactionRecord,
  UserProfile,
} from "@/types";

export const DEMO_STATE_VERSION = 6;

export const DEMO_PERSONAS: Persona[] = [
  {
    key: "publisher",
    address: "0x7A3f4E1c9B2d5F6a8C0e1D3f5A7b9C21D4E6F021",
    name: "林晓",
    role: "任务发布者",
    tagline: "发布需求、托管赏金、验收成果",
    initials: "林",
    tone: "#111827",
  },
  {
    key: "developer",
    address: "0x4B8e2A6c0D9f1E3a5C7b9D2e4F6a8B0c1E3d5F07",
    name: "陈默",
    role: "任务开发者",
    tagline: "领取任务、提交成果、领取赏金",
    initials: "陈",
    tone: "#65A30D",
  },
  {
    key: "creator",
    address: "0x2F61aC4e8B0d3F5a7C9e1B2d4F6a8C0e3B5d7A84",
    name: "苏晴",
    role: "任务发布者",
    tagline: "发布设计 / 写作需求、管理争议",
    initials: "苏",
    tone: "#374151",
  },
  {
    key: "governor",
    address: "0x9D2c6F1e3A5b7C9d0E2f4A6b8C1d3E5f7A9b0C42",
    name: "周予",
    role: "治理参与者",
    tagline: "持有 BOUNTY、委托票权、参与 DAO 仲裁",
    initials: "周",
    tone: "#4B5563",
  },
];

export const ADDR = {
  publisher: DEMO_PERSONAS[0].address,
  developer: DEMO_PERSONAS[1].address,
  creator: DEMO_PERSONAS[2].address,
  governor: DEMO_PERSONAS[3].address,
  voter1: "0x1A2b3C4d5E6f708192A3B4c5D6e7F8091A2B3C4D",
  voter2: "0x3C4d5E6f708192A3B4c5D6e7F8091A2B3C4D5E6F",
  voter3: "0x5E6f708192A3B4c5D6e7F8091A2B3C4D5E6F7081",
};

export const musdc = (v: string): string => parseUnits(v, 6).toString();
export const bounty = (v: string): string => parseUnits(v, 18).toString();
export const eth = (v: string): string => parseUnits(v, 18).toString();
export const h = (seed: string): string => keccak256(toUtf8Bytes(seed));
export const sh = (seed: string): string => sha256(toUtf8Bytes(seed));

const now = () => Math.floor(Date.now() / 1000);
const iso = (daysAgo: number): string => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
const isoMin = (minsAgo: number): string => new Date(Date.now() - minsAgo * 60_000).toISOString();

const BLOCK = 12410237;

function ev(
  seed: string,
  event: string,
  title: string,
  detail: string,
  blockOffset: number,
  time: string,
  actor?: string
): TaskEvent {
  return {
    id: "ev-" + seed,
    event,
    title,
    detail,
    txHash: h("tx:" + seed),
    blockNumber: BLOCK + blockOffset,
    time,
    actor,
  };
}

function resolveCalldata(taskId: number, workerBps: number): string {
  const selector = ethersId("resolveDispute(uint256,uint16)").slice(0, 10);
  const taskArg = BigInt(taskId).toString(16).padStart(64, "0");
  const bpsArg = BigInt(workerBps).toString(16).padStart(64, "0");
  return selector + taskArg + bpsArg;
}

const file = (name: string, size: number): DemoFile => ({ id: "file-" + name, name, size });

function makeTask(partial: Partial<Task> & Pick<Task, "id" | "title" | "description" | "category" | "bountyAmount" | "deadline" | "acceptanceCriteria" | "publisher">): Task {
  const created = partial.createdAt || iso(1);
  return {
    chainTaskId: Number(partial.id) <= 12 ? Number(partial.id) : null,
    metadataId: h("metadata:" + partial.id + ":" + partial.title),
    attachmentIds: [],
    attachmentFiles: [],
    worker: null,
    recordStatus: "PUBLISHED",
    chainStatus: "Open",
    syncStatus: "CONFIRMED",
    reviewEndsAt: null,
    version: 1,
    lastSyncedBlock: BLOCK + 110,
    submissions: [],
    disputes: [],
    events: [],
    createdAt: created,
    updatedAt: created,
    ...partial,
  };
}

export function createSeedState() {
  const t0 = now();

  const tasks: Task[] = [
    makeTask({
      id: "1",
      title: "开发基于 Solidity 的链上投票合约",
      category: "DEVELOPMENT",
      bountyAmount: musdc("120"),
      deadline: t0 + 6 * 86400,
      publisher: ADDR.publisher,
      createdAt: iso(1),
      description:
        "为社区治理场景实现一套可复用的链上投票合约，需要支持提案创建、票权委托、快照投票、执行状态流转，并提供完整的本地测试。",
      acceptanceCriteria:
        "1. 实现提案、投票、执行三阶段状态机，并覆盖边界条件\n2. 支持 ERC20Votes 票权委托与历史快照\n3. 提供 Hardhat 单元测试，核心分支覆盖率不低于 85%\n4. 提交源码仓库、部署脚本与演示说明",
      attachmentIds: ["file-voting-spec.pdf"],
      attachmentFiles: [file("voting-requirements.pdf", 842_000)],
      events: [ev("1-create", "TaskCreated", "任务已创建并托管赏金", "120 mUSDC 已进入 BountyEscrow", 8, iso(1), ADDR.publisher)],
    }),
    makeTask({
      id: "2",
      title: "设计 DAO 治理数据看板 UI",
      category: "DESIGN",
      bountyAmount: musdc("85"),
      deadline: t0 + 4 * 86400,
      publisher: ADDR.publisher,
      worker: ADDR.developer,
      chainStatus: "Claimed",
      createdAt: iso(3),
      description:
        "为 DAO 治理模块设计一套桌面端数据看板，重点呈现提案列表、投票进度、法定票数、委托关系和仲裁记录，整体风格与 BountyDAO 的石墨黑 + 荧光绿视觉一致。",
      acceptanceCriteria:
        "1. 输出桌面端主要页面高保真稿，覆盖提案列表、提案详情、委托弹窗\n2. 给出投票状态、空状态、加载态与错误态设计\n3. 明确颜色、字号、间距与组件规范\n4. 提交源文件与可交互原型链接",
      attachmentIds: ["file-dao-wireframe.pdf"],
      attachmentFiles: [file("dao-governance-wireframe.pdf", 1_240_000)],
      events: [
        ev("2-create", "TaskCreated", "任务已创建并托管赏金", "85 mUSDC 已进入托管", 21, iso(3), ADDR.publisher),
        ev("2-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 29, iso(2), ADDR.developer),
      ],
    }),
    makeTask({
      id: "3",
      title: "撰写质押奖励机制技术说明",
      category: "WRITING",
      bountyAmount: musdc("60"),
      deadline: t0 + 2 * 86400,
      publisher: ADDR.publisher,
      worker: ADDR.developer,
      chainStatus: "Submitted",
      reviewEndsAt: t0 + 2 * 86400,
      createdAt: iso(5),
      description:
        "撰写一份面向开发者的 BOUNTY 质押奖励机制技术说明，解释奖励计算公式、APR 口径、奖励资金池、精度处理和异常场景。",
      acceptanceCriteria:
        "1. 给出 APR 与单用户收益的推导过程与示例\n2. 说明奖励资金池不足时的处理方式\n3. 覆盖 18 位精度与取整规则\n4. 提交 Markdown 源文件与 PDF 版本",
      attachmentFiles: [file("staking-reward-brief.md", 18_000)],
      submissions: [
        {
          id: "sub-3",
          taskId: "3",
          author: ADDR.developer,
          description: "已完成 12 页技术说明，包含 APR 推导、奖励资金池、精度与边界条件分析，并补充了 3 个数值算例。",
          repositoryUrl: "https://github.com/example/staking-reward-notes",
          fileNames: ["staking-reward-spec.pdf", "staking-reward-spec.md"],
          resultHash: sh("task-3-submission"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:sub-3"),
          createdAt: isoMin(1440),
        },
      ],
      events: [
        ev("3-create", "TaskCreated", "任务已创建并托管赏金", "60 mUSDC 已进入托管", 44, iso(5), ADDR.publisher),
        ev("3-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 51, iso(4), ADDR.developer),
        ev("3-submit", "WorkSubmitted", "成果已提交", "成果摘要已写入合约，进入 3 天审核期", 63, isoMin(1440), ADDR.developer),
      ],
    }),
    makeTask({
      id: "4",
      title: "实现 AMM 滑点保护与报价模块",
      category: "DEVELOPMENT",
      bountyAmount: musdc("150"),
      deadline: t0 + 86400,
      publisher: ADDR.publisher,
      worker: ADDR.developer,
      chainStatus: "Submitted",
      reviewEndsAt: t0 - 2 * 3600,
      createdAt: iso(7),
      description:
        "在 AMM 页面实现恒定乘积报价、价格影响、0.3% 手续费、滑点容忍度与最小输出保护，封装成可复用的 TypeScript 模块。",
      acceptanceCriteria:
        "1. 报价与 Router.getAmountOut 保持一致\n2. 支持 0.1% / 0.5% / 1% 与自定义滑点\n3. 处理无交易对、输入为零、储备不足等异常\n4. 提供单元测试与页面接入示例",
      submissions: [
        {
          id: "sub-4",
          taskId: "4",
          author: ADDR.developer,
          description: "已完成报价与滑点保护模块，包含 BigInt 精度处理、价格影响计算与 18 个单元测试，全部通过。",
          repositoryUrl: "https://github.com/example/amm-quote-module",
          fileNames: ["amm-quote.ts", "amm-quote.test.ts"],
          resultHash: sh("task-4-submission"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:sub-4"),
          createdAt: isoMin(4380),
        },
      ],
      events: [
        ev("4-create", "TaskCreated", "任务已创建并托管赏金", "150 mUSDC 已进入托管", 55, iso(7), ADDR.publisher),
        ev("4-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 60, iso(6), ADDR.developer),
        ev("4-submit", "WorkSubmitted", "成果已提交", "审核期已结束，可由领取者领取到期赏金", 71, isoMin(4380), ADDR.developer),
      ],
    }),
    makeTask({
      id: "5",
      title: "Solidity 安全审计与测试报告",
      category: "DEVELOPMENT",
      bountyAmount: musdc("200"),
      deadline: t0 - 3 * 86400,
      publisher: ADDR.publisher,
      worker: ADDR.developer,
      chainStatus: "Completed",
      reviewEndsAt: t0 - 6 * 86400,
      createdAt: iso(12),
      description:
        "对 BountyEscrow、Staking 与 BountyGovernor 合约进行安全审查，重点检查重入、权限控制、状态机与资金结算路径，输出审计报告。",
      acceptanceCriteria:
        "1. 覆盖全部外部函数的权限矩阵\n2. 检查重入、越权、状态机绕过与整数精度问题\n3. 给出风险等级、复现步骤与修复建议\n4. 提交审计报告与修复验证记录",
      submissions: [
        {
          id: "sub-5",
          taskId: "5",
          author: ADDR.developer,
          description: "完成 3 份核心合约的静态审查与 46 项测试验证，未发现高危问题，输出 9 条低风险优化建议并已复核。",
          repositoryUrl: "https://github.com/example/solidity-audit-report",
          fileNames: ["security-audit-report.pdf"],
          resultHash: sh("task-5-submission"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:sub-5"),
          createdAt: iso(4),
        },
      ],
      events: [
        ev("5-create", "TaskCreated", "任务已创建并托管赏金", "200 mUSDC 已进入托管", 80, iso(12), ADDR.publisher),
        ev("5-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 84, iso(10), ADDR.developer),
        ev("5-submit", "WorkSubmitted", "成果已提交", "成果摘要已写入合约", 96, iso(4), ADDR.developer),
        ev("5-approve", "TaskCompleted", "验收通过，赏金已支付", "200 mUSDC 已支付给陈默", 104, iso(2), ADDR.publisher),
      ],
    }),
    makeTask({
      id: "6",
      title: "部署脚本与本地链一键启动配置",
      category: "DEVELOPMENT",
      bountyAmount: musdc("80"),
      deadline: t0 + 5 * 86400,
      publisher: ADDR.creator,
      createdAt: iso(0.5),
      description:
        "整理项目统一部署脚本，提供本地 Hardhat 节点、环境变量模板和一键启动脚本，保证新成员可以在 10 分钟内拉起完整的链上环境。",
      acceptanceCriteria:
        "1. 一条命令完成本地链启动、合约部署与 ABI 导出\n2. 自动生成 deployment/platform.json\n3. 说明 Sepolia 与本地链切换方式\n4. 提供启动脚本与 README",
      events: [ev("6-create", "TaskCreated", "任务已创建并托管赏金", "80 mUSDC 已进入托管", 112, iso(0.5), ADDR.creator)],
    }),
    makeTask({
      id: "7",
      title: "NFT 纪念徽章视觉设计",
      category: "DESIGN",
      bountyAmount: musdc("45"),
      deadline: t0 - 6 * 3600,
      publisher: ADDR.creator,
      createdAt: iso(9),
      description:
        "为完成任务超过 10 次的开发者设计一枚纪念 NFT 徽章，体现链上信誉与贡献，可延展为 3 个稀有度版本。",
      acceptanceCriteria:
        "1. 输出 3 个稀有度版本，统一视觉语言\n2. 提供 512 x 512 透明背景成图\n3. 附设计说明与配色规范\n4. 提交源文件",
      events: [ev("7-create", "TaskCreated", "任务已创建并托管赏金", "45 mUSDC 已进入托管", 120, iso(9), ADDR.creator)],
    }),
    makeTask({
      id: "8",
      title: "品牌官网文案与白皮书初稿",
      category: "WRITING",
      bountyAmount: musdc("70"),
      deadline: t0 + 10 * 86400,
      publisher: ADDR.creator,
      chainStatus: "Cancelled",
      createdAt: iso(11),
      description: "撰写品牌官网首屏文案、产品介绍与项目白皮书初稿。",
      acceptanceCriteria:
        "1. 首页文案不超过 600 字\n2. 白皮书包含背景、架构、经济模型与治理 4 个章节\n3. 提供中英文标题各 5 组",
      events: [
        ev("8-create", "TaskCreated", "任务已创建并托管赏金", "70 mUSDC 已进入托管", 125, iso(11), ADDR.creator),
        ev("8-cancel", "TaskCancelled", "任务已取消，赏金已退还", "70 mUSDC 已退回发布者", 130, iso(10), ADDR.creator),
      ],
    }),
    makeTask({
      id: "9",
      title: "跨链桥安全研究综述",
      category: "OTHER",
      bountyAmount: musdc("150"),
      deadline: t0 - 6 * 86400,
      publisher: ADDR.creator,
      worker: ADDR.developer,
      chainStatus: "Resolved",
      reviewEndsAt: t0 - 8 * 86400,
      createdAt: iso(20),
      description: "调研主流跨链桥的信任模型与历史攻击事件，整理安全设计对比与防御建议。",
      acceptanceCriteria:
        "1. 对比不少于 5 个跨链桥方案\n2. 复盘不少于 6 个真实攻击事件\n3. 给出风险矩阵与防御建议\n4. 提交综述正文与参考资料",
      submissions: [
        {
          id: "sub-9",
          taskId: "9",
          author: ADDR.developer,
          description: "提交 24 页综述与 7 个案例复盘，覆盖消息验证、流动性托管与可达性风险。",
          repositoryUrl: "https://github.com/example/bridge-security-review",
          fileNames: ["bridge-security-review.pdf"],
          resultHash: sh("task-9-submission"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:sub-9"),
          createdAt: iso(9),
        },
      ],
      disputes: [
        {
          id: "dispute-9",
          taskId: "9",
          author: ADDR.creator,
          reason: "综述第 4 章缺少对可达性风险的修复建议，与验收标准第 3 条不完全一致。",
          fileNames: ["acceptance-notes.md"],
          evidenceHash: sh("dispute-9"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:dispute-9"),
          createdAt: iso(8),
        },
      ],
      events: [
        ev("9-create", "TaskCreated", "任务已创建并托管赏金", "150 mUSDC 已进入托管", 140, iso(20), ADDR.creator),
        ev("9-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 146, iso(18), ADDR.developer),
        ev("9-submit", "WorkSubmitted", "成果已提交", "成果摘要已写入合约", 158, iso(9), ADDR.developer),
        ev("9-dispute", "DisputeOpened", "发布者发起争议", "赏金冻结，等待 DAO 仲裁", 164, iso(8), ADDR.creator),
        ev("9-resolve", "DisputeResolved", "DAO 仲裁结算完成", "开发者获得 90 mUSDC，发布者退回 60 mUSDC", 176, iso(5), ADDR.governor),
      ],
    }),
    makeTask({
      id: "10",
      title: "开发任务成果评审助手",
      category: "DEVELOPMENT",
      bountyAmount: musdc("180"),
      deadline: t0 + 3 * 86400,
      publisher: ADDR.creator,
      worker: ADDR.developer,
      chainStatus: "Disputed",
      reviewEndsAt: t0 + 1 * 86400,
      createdAt: iso(6),
      description:
        "开发一个内部成果评审助手：按验收标准逐条生成检查清单，汇总仓库提交记录，并输出评审摘要供发布者确认。",
      acceptanceCriteria:
        "1. 根据验收标准生成可勾选检查清单\n2. 自动读取仓库最近提交与文件变更\n3. 异常分支需要给出明确提示\n4. 提供单元测试与演示视频",
      submissions: [
        {
          id: "sub-10",
          taskId: "10",
          author: ADDR.developer,
          description: "已完成检查清单生成与仓库摘要模块，附 26 个测试用例和 90 秒演示视频。",
          repositoryUrl: "https://github.com/example/review-assistant",
          fileNames: ["review-assistant.zip", "demo.mp4"],
          resultHash: sh("task-10-submission"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:sub-10"),
          createdAt: iso(2),
        },
      ],
      disputes: [
        {
          id: "dispute-10",
          taskId: "10",
          author: ADDR.creator,
          reason: "成果缺少对评审流程异常分支的处理说明，与验收标准第 3 条不一致，申请按 60% 比例结算给开发者。",
          fileNames: ["review-feedback.pdf"],
          evidenceHash: sh("dispute-10"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:dispute-10"),
          createdAt: iso(1),
        },
      ],
      events: [
        ev("10-create", "TaskCreated", "任务已创建并托管赏金", "180 mUSDC 已进入托管", 150, iso(6), ADDR.creator),
        ev("10-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 155, iso(5), ADDR.developer),
        ev("10-submit", "WorkSubmitted", "成果已提交", "成果摘要已写入合约", 166, iso(2), ADDR.developer),
        ev("10-dispute", "DisputeOpened", "发布者发起争议", "赏金冻结，等待 DAO 仲裁", 170, iso(1), ADDR.creator),
      ],
    }),
    makeTask({
      id: "11",
      title: "整理任务大厅筛选体验优化清单",
      category: "DESIGN",
      bountyAmount: musdc("55"),
      deadline: t0 + 2 * 86400,
      publisher: ADDR.creator,
      worker: ADDR.developer,
      chainStatus: "Submitted",
      reviewEndsAt: t0 + 30 * 3600,
      createdAt: iso(4),
      description:
        "梳理任务大厅的筛选、排序、搜索与空状态体验，输出优先级清单、交互流程和低保真原型。",
      acceptanceCriteria:
        "1. 覆盖类型、赏金、发布时间、状态与截止时间筛选\n2. 给出空状态与筛选无结果的设计\n3. 输出移动端适配建议\n4. 提交清单与原型链接",
      submissions: [
        {
          id: "sub-11",
          taskId: "11",
          author: ADDR.developer,
          description: "完成 28 项体验优化清单与 6 张低保真原型，按 P0 / P1 / P2 排定优先级。",
          repositoryUrl: "https://github.com/example/task-filter-ux",
          fileNames: ["filter-ux-checklist.pdf"],
          resultHash: sh("task-11-submission"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:sub-11"),
          createdAt: isoMin(1100),
        },
      ],
      events: [
        ev("11-create", "TaskCreated", "任务已创建并托管赏金", "55 mUSDC 已进入托管", 160, iso(4), ADDR.creator),
        ev("11-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 163, iso(3), ADDR.developer),
        ev("11-submit", "WorkSubmitted", "成果已提交", "等待发布者验收", 169, isoMin(1100), ADDR.developer),
      ],
    }),
    makeTask({
      id: "12",
      title: "优化质押收益计算公式文档",
      category: "WRITING",
      bountyAmount: musdc("75"),
      deadline: t0 + 86400,
      publisher: ADDR.creator,
      worker: ADDR.developer,
      chainStatus: "Disputed",
      reviewEndsAt: t0 + 11 * 3600,
      createdAt: iso(8),
      description:
        "根据最新合约实现修订质押收益公式文档，补充时间加权、取整顺序与小额质押场景的说明。",
      acceptanceCriteria:
        "1. 与 Staking.sol 当前实现保持一致\n2. 增加时间加权与取整顺序示例\n3. 覆盖小额质押与奖励池不足场景\n4. 修订记录清晰可追溯",
      submissions: [
        {
          id: "sub-12",
          taskId: "12",
          author: ADDR.developer,
          description: "已按最新 APR 口径补充边界说明并完成一版修订，发布者超过 24 小时未验收，申请 DAO 仲裁。",
          repositoryUrl: "https://github.com/example/staking-doc-revision",
          fileNames: ["staking-formula-v2.md"],
          resultHash: sh("task-12-submission"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:sub-12"),
          createdAt: isoMin(2400),
        },
      ],
      disputes: [
        {
          id: "dispute-12",
          taskId: "12",
          author: ADDR.developer,
          reason: "修订已按验收标准完成，发布者长期未验收，申请按 70% 比例结算给开发者。",
          fileNames: ["revision-changelog.md"],
          evidenceHash: sh("dispute-12"),
          confirmationStatus: "CONFIRMED",
          txHash: h("tx:dispute-12"),
          createdAt: isoMin(900),
        },
      ],
      events: [
        ev("12-create", "TaskCreated", "任务已创建并托管赏金", "75 mUSDC 已进入托管", 172, iso(8), ADDR.creator),
        ev("12-claim", "TaskClaimed", "开发者领取任务", "陈默 领取了该任务", 175, iso(7), ADDR.developer),
        ev("12-submit", "WorkSubmitted", "成果已提交", "成果摘要已写入合约", 181, isoMin(2400), ADDR.developer),
        ev("12-dispute", "DisputeOpened", "开发者发起争议", "赏金冻结，等待 DAO 仲裁", 184, isoMin(900), ADDR.developer),
      ],
    }),
    makeTask({
      id: "13",
      title: "开发跨链消息看板原型",
      category: "DEVELOPMENT",
      bountyAmount: musdc("110"),
      deadline: t0 + 7 * 86400,
      publisher: ADDR.publisher,
      recordStatus: "DRAFT",
      chainStatus: null,
      chainTaskId: null,
      syncStatus: "UNSYNCED",
      lastSyncedBlock: null,
      createdAt: isoMin(90),
      description: "草稿：设计一个展示跨链消息状态、延迟与失败重试的监控看板原型。",
      acceptanceCriteria: "1. 展示消息列表与状态\n2. 支持按链筛选\n3. 提供失败重试模拟",
    }),
  ];

  const proposalBase = {
    targets: [CONTRACTS.BountyEscrow],
    values: ["0"],
  };

  const proposals: Proposal[] = [
    {
      id: "101",
      title: "争议仲裁：开发任务成果评审助手",
      description:
        "发布者认为任务 #10 的交付成果未覆盖验收标准第 3 条中的异常分支说明，开发者已提交仓库与演示视频。请 BOUNTY 持有者投票决定是否按 60% 赏金支付给开发者、40% 退还发布者。",
      proposer: ADDR.governor,
      state: "Active",
      createdAt: iso(0.9),
      snapshotBlock: BLOCK + 186,
      deadlineBlock: BLOCK + 496,
      forVotes: bounty("86400"),
      againstVotes: bounty("31200"),
      abstainVotes: bounty("9600"),
      quorum: bounty("4000"),
      targets: proposalBase.targets,
      values: proposalBase.values,
      calldatas: [resolveCalldata(10, 6000)],
      descriptionHash: h("proposal-101"),
      dispute: { taskId: 10, workerBps: 6000 },
      votes: [
        { voter: ADDR.voter1, support: "for", weight: bounty("86400"), txHash: h("vote-101-v1"), time: iso(0.6) },
        { voter: ADDR.voter2, support: "against", weight: bounty("31200"), txHash: h("vote-101-v2"), time: iso(0.5) },
        { voter: ADDR.voter3, support: "abstain", weight: bounty("9600"), txHash: h("vote-101-v3"), time: iso(0.4) },
      ],
    },
    {
      id: "102",
      title: "争议仲裁：优化质押收益计算公式文档",
      description:
        "任务 #12 的开发者已按验收标准完成修订，并在提交后等待发布者验收。开发者发起争议并申请按 70% 比例结算。该提案已通过投票，当前等待执行。",
      proposer: ADDR.governor,
      state: "Succeeded",
      createdAt: iso(3),
      snapshotBlock: BLOCK + 190,
      deadlineBlock: BLOCK + 220,
      forVotes: bounty("52000"),
      againstVotes: bounty("19000"),
      abstainVotes: bounty("6000"),
      quorum: bounty("4000"),
      targets: proposalBase.targets,
      values: proposalBase.values,
      calldatas: [resolveCalldata(12, 7000)],
      descriptionHash: h("proposal-102"),
      dispute: { taskId: 12, workerBps: 7000 },
      votes: [
        { voter: ADDR.governor, support: "for", weight: bounty("8600"), txHash: h("vote-102-g"), time: iso(2.6) },
        { voter: ADDR.voter1, support: "for", weight: bounty("43400"), txHash: h("vote-102-v1"), time: iso(2.5) },
        { voter: ADDR.voter2, support: "against", weight: bounty("19000"), txHash: h("vote-102-v2"), time: iso(2.4) },
        { voter: ADDR.voter3, support: "abstain", weight: bounty("6000"), txHash: h("vote-102-v3"), time: iso(2.3) },
      ],
    },
    {
      id: "103",
      title: "争议仲裁：跨链桥安全研究综述",
      description: "任务 #9 的争议已通过投票：开发者获得 60% 赏金（90 mUSDC），发布者退回 40%（60 mUSDC）。提案已执行完毕。",
      proposer: ADDR.governor,
      state: "Executed",
      createdAt: iso(7),
      snapshotBlock: BLOCK + 160,
      deadlineBlock: BLOCK + 180,
      forVotes: bounty("58000"),
      againstVotes: bounty("21000"),
      abstainVotes: bounty("4500"),
      quorum: bounty("4000"),
      targets: proposalBase.targets,
      values: proposalBase.values,
      calldatas: [resolveCalldata(9, 6000)],
      descriptionHash: h("proposal-103"),
      dispute: { taskId: 9, workerBps: 6000 },
      votes: [
        { voter: ADDR.governor, support: "for", weight: bounty("8600"), txHash: h("vote-103-g"), time: iso(6.6) },
        { voter: ADDR.voter1, support: "for", weight: bounty("49400"), txHash: h("vote-103-v1"), time: iso(6.5) },
        { voter: ADDR.voter2, support: "against", weight: bounty("21000"), txHash: h("vote-103-v2"), time: iso(6.4) },
        { voter: ADDR.voter3, support: "abstain", weight: bounty("4500"), txHash: h("vote-103-v3"), time: iso(6.3) },
      ],
    },
    {
      id: "104",
      title: "社区激励：奖励优质任务提交者",
      description:
        "提案建议从社区奖励池中划拨 5,000 BOUNTY，用于奖励在任务交付中评分最高的前 20 名开发者。投票延迟期内，即将开始投票。",
      proposer: ADDR.governor,
      state: "Pending",
      createdAt: iso(0.2),
      snapshotBlock: BLOCK + 210,
      deadlineBlock: BLOCK + 520,
      forVotes: bounty("0"),
      againstVotes: bounty("0"),
      abstainVotes: bounty("0"),
      quorum: bounty("4000"),
      targets: [CONTRACTS.BountyToken],
      values: ["0"],
      calldatas: ["0x"],
      descriptionHash: h("proposal-104"),
      dispute: null,
      votes: [],
    },
    {
      id: "105",
      title: "将 AMM 兑换手续费提高至 1%",
      description: "提案建议将 AMM 兑换手续费由 0.3% 提高到 1%，以增加流动性提供者收益。该提案因反对票占优未获通过。",
      proposer: ADDR.voter2,
      state: "Defeated",
      createdAt: iso(10),
      snapshotBlock: BLOCK + 90,
      deadlineBlock: BLOCK + 120,
      forVotes: bounty("18000"),
      againstVotes: bounty("64200"),
      abstainVotes: bounty("5200"),
      quorum: bounty("4000"),
      targets: [CONTRACTS.AMMRouter],
      values: ["0"],
      calldatas: ["0x"],
      descriptionHash: h("proposal-105"),
      dispute: null,
      votes: [
        { voter: ADDR.governor, support: "against", weight: bounty("8600"), txHash: h("vote-105-g"), time: iso(9.6) },
        { voter: ADDR.voter1, support: "against", weight: bounty("55600"), txHash: h("vote-105-v1"), time: iso(9.5) },
        { voter: ADDR.voter2, support: "for", weight: bounty("18000"), txHash: h("vote-105-v2"), time: iso(9.4) },
        { voter: ADDR.voter3, support: "abstain", weight: bounty("5200"), txHash: h("vote-105-v3"), time: iso(9.3) },
      ],
    },
    {
      id: "106",
      title: "调整 DAO 法定投票率至 4%",
      description: "将 Governor 的法定票数（quorum）调整为 BOUNTY 总供应量的 4%，以保证争议仲裁具有足够代表性。提案已执行。",
      proposer: ADDR.governor,
      state: "Executed",
      createdAt: iso(15),
      snapshotBlock: BLOCK + 40,
      deadlineBlock: BLOCK + 70,
      forVotes: bounty("71000"),
      againstVotes: bounty("12400"),
      abstainVotes: bounty("3300"),
      quorum: bounty("4000"),
      targets: [CONTRACTS.BountyGovernor],
      values: ["0"],
      calldatas: ["0x"],
      descriptionHash: h("proposal-106"),
      dispute: null,
      votes: [
        { voter: ADDR.governor, support: "for", weight: bounty("8600"), txHash: h("vote-106-g"), time: iso(14.6) },
        { voter: ADDR.voter1, support: "for", weight: bounty("62400"), txHash: h("vote-106-v1"), time: iso(14.5) },
        { voter: ADDR.voter2, support: "against", weight: bounty("12400"), txHash: h("vote-106-v2"), time: iso(14.4) },
        { voter: ADDR.voter3, support: "abstain", weight: bounty("3300"), txHash: h("vote-106-v3"), time: iso(14.3) },
      ],
    },
  ];

  const priceHistory = Array.from({ length: 14 }, (_, i) => {
    const day = 13 - i;
    const base = 0.82 + Math.sin(i * 0.9) * 0.025 + (i > 9 ? 0.015 : 0);
    return { t: (t0 - day * 86400) * 1000, price: Math.round(base * 10000) / 10000 };
  });

  const pool: PoolState = {
    reserveBounty: bounty("250000"),
    reserveMusdc: musdc("205000"),
    lpTotalSupply: bounty("226000"),
    volume24hMusdc: musdc("18450"),
    priceHistory,
  };

  const balances: Record<string, DemoBalances> = {
    [ADDR.publisher]: { musdc: musdc("2400"), bounty: bounty("320"), lp: bounty("0"), native: eth("0.42"), weth: eth("0.08") },
    [ADDR.developer]: { musdc: musdc("1250"), bounty: bounty("860"), lp: bounty("12500"), native: eth("0.18"), weth: eth("0.04") },
    [ADDR.creator]: { musdc: musdc("3600"), bounty: bounty("540"), lp: bounty("4200"), native: eth("0.75"), weth: eth("0.12") },
    [ADDR.governor]: { musdc: musdc("5200"), bounty: bounty("8600"), lp: bounty("3000"), native: eth("1.24"), weth: eth("0.2") },
  };

  const stakingPool: StakingPool = {
    totalStaked: bounty("128400"),
    availableRewards: bounty("50000"),
    aprBps: 1250,
  };

  const staking: Record<string, StakingPosition> = {
    [ADDR.publisher]: { staked: bounty("0"), earned: bounty("0"), duration: 0 },
    [ADDR.developer]: { staked: bounty("2500"), earned: bounty("86.42"), duration: 23 * 86400 },
    [ADDR.creator]: { staked: bounty("1800"), earned: bounty("31.5"), duration: 12 * 86400 },
    [ADDR.governor]: { staked: bounty("12000"), earned: bounty("412.8"), duration: 67 * 86400 },
  };

  const swaps: SwapRecord[] = [
    {
      id: "swap-1",
      wallet: ADDR.developer,
      tokenIn: "mUSDC",
      tokenOut: "BOUNTY",
      amountIn: musdc("200"),
      amountOut: bounty("241.62"),
      minOut: bounty("240.41"),
      slippageBps: 50,
      priceImpactBps: 43,
      txHash: h("swap-1"),
      time: iso(2.2),
    },
    {
      id: "swap-2",
      wallet: ADDR.governor,
      tokenIn: "mUSDC",
      tokenOut: "BOUNTY",
      amountIn: musdc("1200"),
      amountOut: bounty("1433.84"),
      minOut: bounty("1426.67"),
      slippageBps: 50,
      priceImpactBps: 257,
      txHash: h("swap-2"),
      time: iso(3.8),
    },
    {
      id: "swap-3",
      wallet: ADDR.creator,
      tokenIn: "BOUNTY",
      tokenOut: "mUSDC",
      amountIn: bounty("300"),
      amountOut: musdc("244.23"),
      minOut: musdc("243.01"),
      slippageBps: 50,
      priceImpactBps: 49,
      txHash: h("swap-3"),
      time: iso(5.1),
    },
    {
      id: "swap-4",
      wallet: ADDR.developer,
      tokenIn: "BOUNTY",
      tokenOut: "mUSDC",
      amountIn: bounty("120"),
      amountOut: musdc("98.37"),
      minOut: musdc("97.88"),
      slippageBps: 50,
      priceImpactBps: 20,
      txHash: h("swap-4"),
      time: iso(7.4),
    },
    {
      id: "swap-5",
      wallet: ADDR.governor,
      tokenIn: "mUSDC",
      tokenOut: "BOUNTY",
      amountIn: musdc("860"),
      amountOut: bounty("1032.48"),
      minOut: bounty("1027.32"),
      slippageBps: 50,
      priceImpactBps: 182,
      txHash: h("swap-5"),
      time: iso(9.6),
    },
  ];

  const liquidityOps: LiquidityRecord[] = [
    {
      id: "liq-1",
      wallet: ADDR.developer,
      kind: "add",
      amountMusdc: musdc("100"),
      amountBounty: bounty("121.95"),
      lpAmount: bounty("109.76"),
      txHash: h("liq-1"),
      time: iso(11),
    },
    {
      id: "liq-2",
      wallet: ADDR.governor,
      kind: "add",
      amountMusdc: musdc("500"),
      amountBounty: bounty("609.76"),
      lpAmount: bounty("548.81"),
      txHash: h("liq-2"),
      time: iso(13),
    },
    {
      id: "liq-3",
      wallet: ADDR.creator,
      kind: "remove",
      amountMusdc: musdc("60"),
      amountBounty: bounty("73.17"),
      lpAmount: bounty("65.85"),
      txHash: h("liq-3"),
      time: iso(15),
    },
  ];

  const stakingHistory: StakingHistoryItem[] = [
    { id: "stake-1", wallet: ADDR.governor, kind: "stake", amount: bounty("12000"), txHash: h("stake-1"), time: iso(67) },
    { id: "stake-2", wallet: ADDR.developer, kind: "stake", amount: bounty("3000"), txHash: h("stake-2"), time: iso(30) },
    { id: "stake-3", wallet: ADDR.developer, kind: "unstake", amount: bounty("500"), txHash: h("stake-3"), time: iso(9) },
    { id: "stake-4", wallet: ADDR.governor, kind: "claim", amount: bounty("182.4"), txHash: h("stake-4"), time: iso(4) },
    { id: "stake-5", wallet: ADDR.creator, kind: "stake", amount: bounty("1800"), txHash: h("stake-5"), time: iso(12) },
  ];

  const profiles: Record<string, UserProfile> = {
    [ADDR.publisher]: {
      address: ADDR.publisher,
      nickname: "林晓",
      bio: "产品负责人，关注去中心化协作与可信履约机制。",
      joinedAt: iso(45),
    },
    [ADDR.developer]: {
      address: ADDR.developer,
      nickname: "陈默",
      bio: "智能合约与前端开发者，喜欢把复杂流程做成清晰的工具。",
      joinedAt: iso(38),
    },
    [ADDR.creator]: {
      address: ADDR.creator,
      nickname: "苏晴",
      bio: "视觉与交互设计，负责 DAO 与任务市场的体验设计。",
      joinedAt: iso(30),
    },
    [ADDR.governor]: {
      address: ADDR.governor,
      nickname: "周予",
      bio: "BOUNTY 长期持有者，参与协议治理与争议仲裁。",
      joinedAt: iso(60),
    },
  };

  const activity: ActivityPoint[] = Array.from({ length: 14 }, (_, i) => {
    const day = 13 - i;
    const date = new Date(Date.now() - day * 86_400_000).toISOString().slice(0, 10);
    const created = [2, 1, 3, 2, 1, 2, 4, 1, 2, 3][i % 10];
    const completed = [1, 2, 2, 1, 2, 1, 3, 2, 1, 2][i % 10];
    const swaps = [5, 4, 6, 3, 7, 5, 8, 4, 6, 5][i % 10];
    const stakingOps = i % 3 === 0 ? 2 : 1;
    const proposals = i === 12 || i === 9 ? 1 : 0;
    const votes = [3, 4, 2, 5, 4, 6, 3, 5, 4, 2][i % 10];
    const paid = musdc(String([120, 85, 200, 60, 150, 95, 180, 70, 120, 85][i % 10]));
    return {
      date,
      createdTasks: created,
      completedTasks: completed,
      swapCount: swaps,
      stakingOperations: stakingOps,
      proposalCount: proposals,
      voteCount: votes,
      workerPaidAmount: paid,
    };
  });

  const transactions: TransactionRecord[] = [
    { id: "tx-rec-1", wallet: ADDR.publisher, action: "CREATE", title: "发布任务 #1", status: "CONFIRMED", txHash: h("tx:1-create"), blockNumber: BLOCK + 8, time: iso(1), detail: "120 mUSDC 已托管" },
    { id: "tx-rec-2", wallet: ADDR.developer, action: "CLAIM", title: "领取任务 #2", status: "CONFIRMED", txHash: h("tx:2-claim"), blockNumber: BLOCK + 29, time: iso(2), detail: "任务 #2" },
    { id: "tx-rec-3", wallet: ADDR.developer, action: "SUBMIT", title: "提交任务 #3 成果", status: "CONFIRMED", txHash: h("tx:sub-3"), blockNumber: BLOCK + 63, time: isoMin(1440), detail: "成果摘要已记录" },
    { id: "tx-rec-4", wallet: ADDR.publisher, action: "APPROVE", title: "验收任务 #5", status: "CONFIRMED", txHash: h("tx:5-approve"), blockNumber: BLOCK + 104, time: iso(2), detail: "支付 200 mUSDC" },
    { id: "tx-rec-5", wallet: ADDR.creator, action: "OPEN_DISPUTE", title: "任务 #10 发起争议", status: "CONFIRMED", txHash: h("tx:dispute-10"), blockNumber: BLOCK + 170, time: iso(1), detail: "证据摘要已上链" },
    { id: "tx-rec-6", wallet: ADDR.developer, action: "SWAP", title: "mUSDC → BOUNTY 兑换", status: "CONFIRMED", txHash: h("swap-1"), blockNumber: BLOCK + 101, time: iso(2.2), detail: "200 mUSDC → 241.62 BOUNTY" },
    { id: "tx-rec-7", wallet: ADDR.governor, action: "VOTE", title: "提案 #106 投票", status: "CONFIRMED", txHash: h("vote-106-g"), blockNumber: BLOCK + 46, time: iso(14.6), detail: "支持 · 8,600 BOUNTY" },
    { id: "tx-rec-8", wallet: ADDR.governor, action: "STAKE", title: "质押 BOUNTY", status: "CONFIRMED", txHash: h("stake-1"), blockNumber: BLOCK + 32, time: iso(67), detail: "12,000 BOUNTY" },
  ];

  const delegates: Record<string, string> = {
    [ADDR.publisher]: ADDR.publisher,
    [ADDR.developer]: ADDR.developer,
    [ADDR.creator]: ADDR.creator,
    [ADDR.governor]: ADDR.governor,
  };

  return {
    version: DEMO_STATE_VERSION,
    savedAt: Date.now(),
    tasks,
    proposals,
    pool,
    balances,
    staking,
    stakingPool,
    swaps,
    liquidityOps,
    stakingHistory,
    transactions,
    profiles,
    activity,
    delegates,
  };
}

export type DemoState = ReturnType<typeof createSeedState>;
