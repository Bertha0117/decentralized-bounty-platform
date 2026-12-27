# BountyDAO 前端

去中心化任务赏金与可信履约平台前端，采用配色方案 D（石墨黑 × 荧光绿）。覆盖首页、任务大厅、发布任务、任务详情、AMM、质押、DAO 治理、个人中心与链上数据页面。

## 功能范围

- 首页：品牌介绍、平台数据、BOUNTY/mUSDC 池与价格、最新任务 / 热门任务切换、近 7 日活跃图表、赏金流转闭环、钱包入口。
- 任务大厅：关键词搜索、类型 / 状态 / 赏金范围 / 发布时间 / 截止时间筛选、排序、分页、卡片 / 列表视图。
- 发布任务：三步向导（填写需求 → 确认与授权 → 上链发布）、表单校验、附件选择、草稿保存与继续编辑、mUSDC 授权与 createTask 流程、成功回执。
- 任务详情：链上状态机、按角色和状态显示操作（领取、提交成果、验收支付、审核期满领取、取消、过期退款、发起争议）、成果快照、争议证据、流转时间线、仲裁提案入口。
- AMM：恒定乘积报价、0.3% 手续费、价格影响、滑点容忍度、最低输出保护、兑换、添加 / 移除流动性、价格走势图、历史记录。
- 质押：质押、解除质押、领取收益、头寸统计、收益曲线、质押历史、奖励机制说明。
- DAO：投票权委托、提案列表与筛选、提案详情、支持 / 反对 / 弃权投票、执行提案、争议分账比例、投票记录、发起提案。
- 个人中心：个人资料、资产、我的任务、交易记录、质押记录、DAO 记录、资料设置、ECharts 数据图表。
- 链上数据：同步状态、事件日志筛选、链上任务、交易登记、刷新同步。
- 全局：钱包登录（MetaMask / 演示身份）、交易确认弹窗（步骤 + 确认数 + 交易哈希）、Toast 通知、同步状态条、错误态 / 空状态 / 加载态、移动端导航抽屉与响应式布局。

## 技术栈

- Vue 3.5 + TypeScript + Vite 8
- Vue Router 4 + Pinia 3
- Ethers v6（MetaMask、合约读写、单位换算）
- ECharts 6（SVG 渲染器）
- Axios（Spring Boot 接口）
- 自研轻量 UI 组件 + 内联 Lucide 风格图标（不依赖第三方 UI 库，统一配色 D 视觉）

## 快速开始

~~~powershell
cd D:\decentralized-bounty-platform\frontend
npm install
Copy-Item .env.example .env.local
npm run dev
~~~

打开 http://localhost:5173/ 。如果交付目录里已带有 node_modules，可直接执行 npm run dev；重新安装依赖后请按 package.json 执行 npm install。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| VITE_API_BASE_URL | http://localhost:8080/api | Spring Boot 接口地址，包含 /api |
| VITE_CHAIN_ID | 11155111 | Sepolia chainId |
| VITE_RPC_URL | https://ethereum-sepolia-rpc.publicnode.com | 只读 RPC |
| VITE_DATA_MODE | auto | auto 自动探测后端；demo 强制演示；live 强制实时 |
| VITE_CHAIN_NAME | Sepolia | 本地 Hardhat 可设为 Hardhat Local |

本地 Hardhat 联调可使用 VITE_CHAIN_ID=31337、VITE_RPC_URL=http://127.0.0.1:8545、VITE_CHAIN_NAME=Hardhat Local。实时模式下，前端会自动把后端 /config/network 下发的合约地址应用到 CONTRACTS（覆盖默认 Sepolia 地址），也可以在 .env.local 中用 VITE_MOCK_USDC_ADDRESS、VITE_BOUNTY_ESCROW_ADDRESS 等变量显式覆盖（见 .env.example 注释）。

## 数据模式

- auto：启动时探测 /config/network，后端可达则进入实时模式，否则自动进入演示模式。
- demo：使用 src/data/seed.ts 与 Pinia 本地仓库，全部状态保存在浏览器 localStorage，24 小时后自动重置。顶栏数据源菜单可一键重置演示数据。
- live：调用 Spring Boot 接口并通过 MetaMask 调用 Sepolia 合约。

演示身份（连接钱包弹窗或顶栏钱包菜单切换）：

| 身份 | 地址 | 用途 |
| --- | --- | --- |
| 林晓（任务发布者） | 0x7A3f4E1c9B2d5F6a8C0e1D3f5A7b9C21D4E6F021 | 发布任务、验收、取消、发起争议 |
| 陈默（任务开发者） | 0x4B8e2A6c0D9f1E3a5C7b9D2e4F6a8B0c1E3d5F07 | 领取任务、提交成果、领赏金、质押、争议 |
| 苏晴（任务发布者） | 0x2F61aC4e8B0d3F5a7C9e1B2d4F6a8C0e3B5d7A84 | 发布任务、管理争议 |
| 周予（治理参与者） | 0x9D2c6F1e3A5b7C9d0E2f4A6b8C1d3E5f7A9b0C42 | 委托票权、DAO 投票、发起与执行提案 |

演示种子数据包含 13 个任务（覆盖待领取 / 进行中 / 待审核 / 争议中 / 已完成 / 已取消 / 已过期 / 已仲裁结算 / 草稿）、6 个提案、AMM 池与兑换记录、质押记录、交易记录与 14 天活动数据。

## 后端与合约对接（供联调同学参考）

- API 客户端：src/api/client.ts 与 src/api/index.ts，覆盖 backend/docs/frontend-api.md 的 37 个 HTTP 操作；自动解包 {code,message,data,requestId}，附带 Bearer JWT，401 时清理会话并触发重新登录。
- 合约层：src/contracts/abis 下的 9 份 ABI 复制自 contracts/abi；Sepolia 默认地址见 src/config/network.ts。实时模式下后端 /config/network 的 contracts 清单会通过 applyRuntimeContracts 自动覆盖默认地址，因此 Sepolia 与本地 Hardhat 都能使用。
- 合约调用：src/contracts/operations.ts 已实现 approve、createTask、claimTask、submitWork、approveWork、claimAfterReview、cancelTask、refundExpired、openDispute、swapExactTokensForTokens、addLiquidity、removeLiquidity、stake、unstake、claim、delegate、castVote、proposeDisputeResolution、propose、execute。
- 交易确认：src/services/repository.ts 的 registerAndWait 在获得 txHash 后登记任务交易，并轮询 /tasks/{id}/transactions/{txHash}；PENDING、REORGED、同步中均不会显示为成功。
- 钱包登录：auth/challenge → MetaMask 原样 signMessage(challenge.message) → auth/login → JWT；只保存 accessToken，不保存私钥；钱包切换或 401 清理会话。
- 金额与摘要：全部使用最小单位字符串与 BigInt 计算（mUSDC 6 位、BOUNTY 18 位）；resultHash / evidenceHash 由后端生成后原样传给合约。
- 文件：实时模式下提交成果、争议与头像都会先调用 POST /files，再携带返回的文件 ID 调用业务接口。

说明：当前开发环境没有 MetaMask 插件、也没有启动 Spring Boot 后端，因此真实 MetaMask 签名、Sepolia 交易与后端联调未实际执行；演示模式完整覆盖了全部页面与交互。真实调用逻辑已按仓库接口文档与 ABI 实现，需要联调同学在本机后端与钱包环境下逐项验收（步骤见 backend/docs/MEMBER5-HANDOFF.md）。

## 目录结构

~~~
frontend/
  src/
    api/               Axios 客户端与 37 个接口封装
    components/        布局、弹窗、任务卡片、状态轨、图表等公共组件
    config/network.ts  Sepolia 地址、代币精度与环境变量
    contracts/         9 份 ABI、合约工厂与链上操作
    data/seed.ts       演示种子数据
    router/index.ts    路由与登录守卫
    services/          repository（演示 / 实时双模式仓库）
    stores/            app / wallet / tx / toast / demo
    styles/            配色 D 设计令牌与全局样式
    types/             Task、Proposal、Transaction 等类型
    utils/             金额、AMM 数学、任务规则、图表配置
    views/             10 个业务页面
  tests/               核心单元测试（Node 原生 TS 运行）
  docs/frontend-checklist.md  需求完成度测试报告
~~~

## 文档

- [前端完成内容清单](docs/frontend-completed.md)
- [前端需求完成度测试报告](docs/frontend-checklist.md)
- [前后端与合约三端联调运行手册](docs/how-to-run-fullstack.md)

## 测试

~~~powershell
npm run typecheck  # 需要已安装 vue-tsc
npm run build
npm test           # 需要 Node 22.18+ / 24+ / 26（原生 TypeScript 支持）
~~~

本次交付已验证：TypeScript 类型检查 0 错误、核心单元测试 8/8 通过、Vite 生产构建成功（963 个模块）、浏览器逐页走查控制台 0 错误、390px / 360px 移动端无横向溢出。详细的需求对照与操作记录见 docs/frontend-checklist.md。

## 已知限制

- 真实 MetaMask / 后端 / Sepolia 交易未在本环境实测，代码路径已就绪，待三端联调。
- 演示模式下附件只保留文件名与大小，不读取文件内容；实时模式通过 /files 上传。
- ECharts 打包体积约 1.1 MB（构建时仅有 chunk 体积提示，不影响运行）；后续可改为按需引入。
- AMM 页提供 WETH 标签与真实 ETH ↔ WETH 包装 / 赎回功能；当前合约未创建 WETH 交易池，因此不将 WETH 作为可兑换交易对展示。
