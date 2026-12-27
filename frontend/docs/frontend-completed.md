# BountyDAO 前端完成内容清单

适用工程：D:\decentralized-bounty-platform\frontend
配色方案：D · 石墨黑 × 荧光绿
技术栈：Vue 3 + Vite + TypeScript + Pinia + Vue Router + Ethers v6 + ECharts 6 + Axios（自研轻量 UI 组件与内联图标）

## 一、页面清单

| 路由 | 页面 | 已完成内容 |
| --- | --- | --- |
| / | 首页 | 品牌英雄区（Canvas 链上网络交互背景）、平台介绍、平台任务总量 / 已完成 / 已支付赏金 / 托管赏金 / DAO 提案数、BOUNTY 价格与 24h 涨跌、BOUNTY/mUSDC 池储备、最新任务 / 热门任务切换、近 7 日活跃柱状图、赏金流转闭环、钱包入口 |
| /tasks | 任务大厅 | 关键词搜索、类型筛选、状态筛选、快捷状态标签、排序（最新发布 / 赏金最高 / 截止最早 / 最早发布）、赏金范围、发布时间范围、截止时间筛选、卡片 / 列表视图切换、分页、空状态与重置 |
| /publish | 发布任务 | 三步向导（填写需求 → 确认与授权 → 上链发布）、标题 / 分类 / 赏金 / 截止时间 / 描述 / 验收标准 / 附件表单与校验、保存草稿、草稿列表与继续编辑、mUSDC 授权与 createTask 演示 / 实时流程、交易确认弹窗、成功回执（taskId / chainTaskId / txHash） |
| /tasks/:id | 任务详情 | 任务说明、逐条验收标准、附件、发布者与领取者、赏金托管、chainTaskId / metadataId / 同步状态、五阶段状态轨、按角色与状态显示操作：领取任务、提交成果、验收通过并支付、审核期满领取、取消并退款、触发过期退款、发起争议、发起仲裁提案 / 查看提案；成果记录、争议记录、流转时间线 |
| /amm | 兑换与流动性 | 兑换（实时报价、参考汇率、0.3% 手续费、价格影响、滑点预设 0.1% / 0.5% / 1% / 自定义、最低收到、路由）、添加流动性（两种代币比例联动、预计 LP、池子份额）、移除流动性（25% / 50% / 75% / 100%、预计返还）、价格走势图、池子信息、历史记录与筛选 |
| /staking | 质押 | 当前 APR、协议总质押、我的质押、待领取收益、质押 / 解除质押切换与 MAX、授权并质押、解除质押、领取收益、头寸卡片、30 日收益曲线、质押历史、奖励机制说明（公式、奖励来源、与 DAO 的关系） |
| /dao | DAO 治理 | 我的投票权、提案门槛、进行中 / 可执行提案数、投票权委托（输入地址 / 委托给自己）、治理流程说明、提案筛选（全部 / 进行中 / 可执行 / 已结束）、提案卡片（票数条、法定票数进度、投票状态、执行提案）、发起提案弹窗 |
| /dao/:id | 提案详情 | 提案说明、争议仲裁结算（关联任务、开发者 / 发布者分账金额与比例条）、投票结果环形图与票数条、法定票数进度、执行参数（targets / values / calldatas / descriptionHash）、投票记录表、支持 / 反对 / 弃权投票确认、执行提案确认、状态说明 |
| /me | 个人中心 | 资料头部、概览统计卡、任务状态分布环形图、赏金支付趋势、AMM 交易量、DAO 投票分布、质押收益曲线、最近动态；资产（ETH / mUSDC / BOUNTY / LP 与估值）；我的任务（发布 / 领取 / 草稿）；交易记录（筛选与表格）；质押记录；DAO 记录；资料设置（昵称、简介、头像上传） |
| /chain | 链上数据 | 同步状态 / 最新区块 / 确认数要求 / 已索引事件数、同步状态提示、事件日志（类型筛选 + 关键词搜索）、链上任务表（含仅链上任务处理）、交易登记表、刷新同步 |
| 404 | 不存在页面 | 404 提示与返回入口 |

## 二、全局组件与交互能力

- AppHeader：顶部导航、当前页高亮、数据源切换菜单（演示模式 / 实时后端、刷新同步、重置演示数据、链上数据）、钱包菜单（身份、个人中心、切换演示身份、退出）、移动端汉堡导航抽屉。
- AppFooter：品牌与说明、模块导航、合约地址外链与复制、数据源与区块高度、重置演示数据。
- WalletModal：MetaMask 连接区（检测插件、切链 / 加链、签名登录）、4 个演示身份卡片（林晓 / 陈默 / 苏晴 / 周予）、错误提示与说明。
- TxProgressModal：多步骤交易进度、当前步骤 / 完成 / 失败状态、进度条、确认数、交易哈希（复制 / Etherscan 外链）、失败原因提示。
- ToastHost：成功 / 错误 / 警告 / 信息通知，自动消失与手动关闭。
- 公共组件：UiModal、DataChart（ECharts SVG 渲染 + ResizeObserver）、FilePicker（点击 / 拖拽、数量与大小提示）、StatusBadge、CategoryBadge、ProposalStateBadge、AddressChip（头像 / 复制）、TxHash（复制 / 外链）、StatCard、PageHeader、SectionHeading、EmptyState、UiPagination、HeroCanvas、AppIcon（50+ 内联图标）。
- 状态与反馈：加载骨架、空状态、错误重试、表单校验、不可用按钮原因提示、区块浏览器外链（演示模式自动隐藏假 hash 外链）。

## 三、数据与三端对接层

### 1. 后端接口（src/api）

- Axios 客户端：baseURL 来自 VITE_API_BASE_URL（默认 http://localhost:8080/api）；自动解包 {code,message,data,requestId}；自动附带 Bearer JWT；401 清理 token 并触发重新登录。
- 覆盖 backend/docs/frontend-api.md 全部 37 个 HTTP 操作：配置与同步（/health、/config/network、/chain/sync-status）、钱包认证（/auth/challenge、/auth/login）、用户与文件（/user/profile、/files、/files/{id}/content）、任务（/tasks 列表 / 创建 / 详情 / 更新、submissions、disputes、transactions 登记与查询）、链上数据（/chain/events、/chain/tasks、/transactions、/transactions/registrations）、AMM（/amm/history、/amm/pairs、/amm/pool、/amm/quote）、质押与资产（/staking/summary、/staking/history、/user/assets）、DAO（/dao/proposals、详情、votes、/dao/voting-power）、统计（/statistics/overview、/statistics/me、/statistics/activity）。
- 后端错误码与 HTTP 状态的处理集中在 ApiError 中，页面显示 message，不伪造成功状态。

### 2. 智能合约（src/contracts）

- contracts/abi 下的 9 份 ABI 已复制到前端 src/contracts/abis：BountyEscrow、BountyGovernor、BountyToken、MockUSDC、WETH、AMMFactory、AMMPair、AMMRouter、Staking。
- Sepolia 默认地址与前端 config/network.ts 一致；实时模式下后端 /config/network 下发的 contracts 清单会通过 applyRuntimeContracts 自动覆盖地址，支持 Sepolia 与本地 Hardhat 切换。
- Ethers v6 操作（src/contracts/operations.ts）：approve、createTask、claimTask、submitWork、approveWork、claimAfterReview、cancelTask、refundExpired、openDispute、swapExactTokensForTokens、wrapEth、unwrapEth、addLiquidity、removeLiquidity、stake、unstake、claim、delegate、castVote（含 reason）、proposeDisputeResolution、propose、execute。
- MetaMask：检查账户 -> 检查 / 切换链（不支持时自动 wallet_addEthereumChain）-> auth/challenge -> 原样 signMessage(challenge.message) -> auth/login -> 保存 accessToken；钱包切换与 401 自动清理会话。
- 交易确认：登记任务交易后轮询 /tasks/{id}/transactions/{txHash}；FAILED / REORGED 直接抛错并在弹窗显示，PENDING 不显示成功；任务操作确认后重新读取任务与提案，链上状态以确认区块为准。

### 3. Pinia 状态与双模式仓库

- stores/app：数据源模式（demo / live / auto）、网络配置、链同步状态、轮询刷新、运行时合约覆盖。
- stores/wallet：地址、chainId、JWT、MetaMask 连接、演示身份切换、退出与事件监听。
- stores/tx：交易会话、步骤、确认数、成功 / 失败状态、runDemo 演示执行器。
- stores/toast：全局消息队列。
- stores/demo + data/seed：演示数据（13 个任务覆盖全部状态、6 个提案、AMM 池与兑换、流动性、质押、交易、14 天活动），全部动作可交互并写入 localStorage，24 小时自动重置，可手动重置。
- services/repository：页面只调用这一层，统一分派演示与实时模式；读取函数覆盖首页、任务、提案、AMM、质押、资产、交易、个人中心、链上数据、活动统计；动作函数覆盖任务全生命周期、发布、AMM、质押、DAO、资料更新。

### 4. 工具与工程化

- utils/format：BigInt 金额解析 / 格式化（mUSDC 6 位、BOUNTY 18 位）、地址 / 哈希缩写、时间与相对时间、bytes32 / sha256 演示摘要、随机交易哈希、UID。
- utils/amm：恒定乘积 getAmountOut、滑点后最低输出、价格影响、quoteLiquidity、previewLiquidity、humanPrice。
- utils/task：任务状态与分类元数据、提案状态元数据、领取 / 提交 / 验收 / 审核期满领取 / 取消 / 过期退款 / 争议规则、仲裁分账。
- utils/charts：折线、柱状、环形图配置（配色 D，深浅轴与 tooltip 统一）。
- 设计令牌：src/styles/tokens.css 与 base.css，含颜色、间距、圆角、阴影、按钮、表单、徽章、表格、Tabs、进度条、响应式断点与 reduced-motion。

## 四、演示身份与可测场景

| 演示身份 | 角色 | 可验证场景 |
| --- | --- | --- |
| 林晓 | 任务发布者 | 发布任务、验收支付、取消任务、发起争议、编辑资料 |
| 陈默 | 任务开发者 | 领取任务、提交成果、领取到期赏金、发起争议、AMM 兑换 / 流动性、质押、个人中心图表 |
| 苏晴 | 任务发布者 | 管理争议任务、取消 / 过期退款 |
| 周予 | 治理参与者 | 委托票权、DAO 投票、发起提案、执行仲裁、领取质押收益 |

种子任务覆盖：Open、Claimed、Submitted（审核中）、Submitted（审核期满）、Completed、Cancelled、Open 已过期、Resolved、Disputed（有进行中提案）、Disputed（有可执行提案）、草稿。

## 五、测试与验证结果

- TypeScript 类型检查：通过（0 错误）。
- 核心单元测试：8 / 8 通过（node --import ./tests/register.mjs --test tests/core.test.ts）。
- Vite 生产构建：通过（963 个模块，约 0.8 秒；ECharts 大 chunk 仅有提示）。
- 浏览器走查：10 个路由全部访问；桌面 1440×900，移动 390×844 / 360×800；控制台 0 错误；无横向溢出。
- 实测流程：
  - 演示身份登录 / 切换 / 退出，刷新保持登录。
  - 任务大厅 12 个任务分页、关键词过滤。
  - 发布任务三步向导：校验、授权、createTask、成功回执，新任务出现在大厅。
  - 领取任务 -> 提交成果 -> 发布者验收支付，角色与状态随身份切换正确。
  - 发起争议 -> 自动生成仲裁提案 -> 跳转提案详情。
  - DAO 提案 #101 投票、#102 执行后任务 #12 按 70% / 30% 分账（52.50 / 22.50 mUSDC）。
  - 委托给陈默后票权归 0，委托回自己恢复 21,012.80 BOUNTY。
  - 发起社区提案 #107 并跳转详情。
  - AMM 100 mUSDC -> 121.52 BOUNTY（价格影响 0.35%）；添加流动性比例联动；移除 3,125 LP 返还 2,836.00 mUSDC + 3,455.17 BOUNTY。
  - 质押 / 解除质押各 100 BOUNTY；领取收益 412.80 BOUNTY；历史记录完整。
  - 个人中心 7 个 Tab、陈默 5 张 ECharts 图表、资产估值、资料修改。
  - 链上数据 58 条事件、13 个链上任务、21 条交易登记与同步刷新。
- 未在本环境实测（需联调）：真实 MetaMask 签名与切链、Spring Boot 真实接口、Sepolia / 本地 Hardhat 真实交易与事件同步。实时模式代码路径已全部接好，按 docs/how-to-run-fullstack.md 执行三端联调验收即可。

## 六、交付文件

- src/：全部前端源码（API、合约、组件、页面、状态、样式、工具）。
- public 无静态大资源依赖；图标与 Canvas 均为代码内置。
- tests/：核心单元测试与 Node 别名加载器。
- .env.example：环境变量模板（含本地 Hardhat 可选配置）。
- README.md：工程说明与运行方式。
- docs/frontend-checklist.md：逐条需求测试报告。
- docs/how-to-run-fullstack.md：前后端与合约三端联调运行手册。
- docs/frontend-completed.md：本清单。
