# 前后端与合约三端联调运行手册

本手册说明如何把 BountyDAO 的 Vue 3 前端、Spring Boot 后端、MySQL 与 Solidity 合约连接起来并跑通系统。默认方案使用仓库已交付的 Sepolia 部署；如需离线演示，可使用方案 B 的本地 Hardhat 部署。

## 一、系统组成与端口

| 组件 | 目录 | 默认地址 / 端口 | 说明 |
| --- | --- | --- | --- |
| 前端 | frontend | http://localhost:5173 | Vue 3 + Vite；通过 Axios 调后端，通过 ethers + MetaMask 调合约 |
| 后端 | backend | http://localhost:8080/api | Spring Boot 3.5.9 + MySQL + Web3j；负责链下数据、事件同步与交易核验 |
| 数据库 | MySQL | 127.0.0.1:3306 / 库 bounty_platform | Flyway 首次启动自动建表（含记录共 14 张） |
| 区块链 | contracts | Sepolia（11155111）或本地 Hardhat（31337） | 9 个合约：MockUSDC、BountyToken、BountyGovernor、BountyEscrow、AMMFactory、AMMPair、AMMRouter、Staking、WETH |
| 钱包 | MetaMask | — | 用户签名登录、授权代币、发起全部链上交易 |

数据流向：

1. 前端 Axios 调 Spring Boot，读取任务描述、文件、个人资料、历史与统计。
2. 前端 ethers 通过 MetaMask 发起 approve / createTask / claimTask / submitWork / swap / stake / 投票等交易。
3. Spring Boot 通过 Web3j 读取合约、监听事件、核验交易收据，并写入 MySQL 投影。
4. 前端再次读取后端与链上数据，展示真实状态；交易状态以确认区块为准，PENDING / REORGED 不会显示成功。

## 二、准备清单

- Node.js 22.13.0 或更新 LTS（合约文档使用 22.16，本前端在 26.13 验证；不要过旧）。
- npm（建议 10+）。
- Java 17+（后端以 Java 17 字节码构建，本机 24.0.2 可运行）。
- Maven 3.9+ 或 4.0 系列（后端 README 说明）。
- MySQL 8（本机 3306；也可自定义端口）。
- MetaMask 浏览器扩展。
- 可以访问 Sepolia RPC 的网络，或本地 Hardhat 节点（仅本机可访问）。
- PowerShell（Windows 下后端 Start-Local.ps1 与前端 npm 命令均使用）。

## 三、方案 A（默认）：Sepolia 三端联调

### 第 1 步：准备 MySQL 数据库

在 Navicat 或 MySQL 客户端连接本机 MySQL（127.0.0.1:3306，账号通常为 root），执行：

~~~sql
CREATE DATABASE IF NOT EXISTS bounty_platform
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
~~~

无需手动建表。后端第一次启动会执行 Flyway 迁移，自动创建用户、登录挑战、文件、任务、成果、争议、交易与链上同步等表。

### 第 2 步：启动 Spring Boot 后端（默认 Sepolia）

推荐使用仓库自带脚本，在 PowerShell 执行：

~~~powershell
Set-Location D:\decentralized-bounty-platform\backend
.\Start-Local.ps1
~~~

脚本默认使用 127.0.0.1:3306 / 库 bounty_platform / 后端端口 8080 / 前端来源 http://localhost:5173，并按提示输入 MySQL 用户名和密码。JWT 密钥会自动生成并加密保存在 backend/data/local-jwt-key.xml（不提交仓库）。如果 MySQL 端口不是 3306，可用：

~~~powershell
.\Start-Local.ps1 -DbPort 3307
~~~

如果不使用脚本，可参考 backend/.env.example 手工设置环境变量（应用不会自动读取 .env 文件）：

~~~powershell
$env:DB_URL='jdbc:mysql://localhost:3306/bounty_platform?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC'
$env:DB_USERNAME='你的数据库账号'
$env:DB_PASSWORD='你的数据库密码'
$env:JWT_SECRET=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$env:FRONTEND_ORIGINS='http://localhost:5173'
$env:SERVER_PORT='8080'
$env:SEPOLIA_RPC_URL='https://ethereum-sepolia-rpc.publicnode.com'
$env:CHAIN_READ_ENABLED='true'
$env:CHAIN_CONFIRMATIONS='2'
$env:CHAIN_SYNC_ENABLED='true'
cd D:\decentralized-bounty-platform\backend
mvn spring-boot:run
~~~

后端默认读取随工程附带的 Sepolia 部署清单（chainId 11155111，部署起始区块 12410237），无需额外指定 DEPLOYMENT_MANIFEST。第一次启动可能需要下载 Maven 依赖，请耐心等待。

### 第 3 步：确认后端与链同步就绪

启动成功后（日志出现 Tomcat started on port 8080 与 Started BountyApplication），在 PowerShell 中检查：

~~~powershell
Invoke-RestMethod http://localhost:8080/api/health
Invoke-RestMethod http://localhost:8080/api/config/network
Invoke-RestMethod http://localhost:8080/api/chain/sync-status
~~~

验收要点：

- /health 返回 code=OK。
- /config/network 的 chainId 为 11155111，contracts 数组包含 9 个合约地址（与前端 src/config/network.ts 默认地址一致）。
- /chain/sync-status 中 enabled=true、lastError=null；首次启动从部署区块 12410237 补扫历史事件，caughtUp=false 时页面会显示“正在同步”，此时历史列表为空不代表链上没有记录，等待 caughtUp=true 再开始主要联调。

### 第 4 步：启动前端并配置环境变量

~~~powershell
Set-Location D:\decentralized-bounty-platform\frontend
npm install
Copy-Item .env.example .env.local
npm run dev
~~~

说明：

- 交付目录若已带 node_modules，可直接 npm run dev；重新安装依赖后执行 npm install。
- .env.local 至少确认：VITE_API_BASE_URL=http://localhost:8080/api、VITE_CHAIN_ID=11155111、VITE_RPC_URL 使用可访问的 Sepolia RPC、VITE_DATA_MODE=auto（后端可达自动进入实时模式；也可写 live 强制实时、demo 强制演示）。
- 打开 http://localhost:5173/，顶栏数据源按钮应显示“实时后端”与递增的区块高度。如果显示“演示模式”，点击顶栏数据源按钮 → “切换到实时后端”，确认后端 CORS 与地址正确。
- 如果打不开 npm 命令，先确认 Node.js 已安装并在新的 PowerShell 窗口中可用。

### 第 5 步：配置 MetaMask 与测试账户

1. 在 MetaMask 中启用/添加 Sepolia 测试网络（chainId 11155111），准备少量 Sepolia ETH 作为 Gas。
2. 至少准备两个钱包账号：一个作为任务发布者，一个作为任务开发者（领取者）；如需完整 DAO 仲裁，再准备一个持有 BOUNTY 并完成委托的治理账号。
3. 导入代币合约（可选，点击 MetaMask “导入代币” 填入地址）：MockUSDC 0x87C4dB2c9e34a7bc1b786d14202139c5A5B5d198（6 位精度）、BOUNTY 0x1DF1321C20F26254ee48F2bBd82A542b7019A90C（18 位）、WETH 0x1389AccA95A3DcE39253ADAb8758054A95aEdFa0。
4. 账户需要余额：发布者需要 mUSDC 用于托管赏金；开发者需要 mUSDC 以接收赏金（也可到 AMM 用 mUSDC 兑换 BOUNTY）；治理账号需要 BOUNTY 并在 DAO 页面“委托给自己”获得票权。测试币可从部署/管理员账号按合约权限转入或通过 MockUSDC.mint 增发（仅测试网）。
5. 如果前后端使用不同机器或地址，请相应调整 RPC、后端地址与 FRONTEND_ORIGINS，详见第 7 步。

### 第 6 步：三端联调验收流程（建议按顺序执行）

| 步骤 | 操作 | 预期结果（前端 + 后端 + 合约） |
| --- | --- | --- |
| 1 | 打开 http://localhost:5173，点击“连接钱包”，选择 MetaMask | 切换到 Sepolia / 11155111；对后端 challenge.message 原样签名；登录成功；顶栏显示钱包地址与“实时后端” |
| 2 | 发布任务：进入“发布任务”，填标题 / 描述 / 分类 / 赏金 / 截止时间 / 验收标准，上传附件，先“保存草稿”，再“下一步” | 草稿出现在“我的草稿”；确认页展示汇总；保存草稿不发起链上交易 |
| 3 | 点击“确认并授权发布”，在 MetaMask 中先确认 approve，再确认 createTask | 交易确认弹窗逐步显示；createTask 成功后显示 taskId / chainTaskId / txHash；后端登记 CREATE 并轮询至 CONFIRMED；任务大厅出现 Open 任务 |
| 4 | 切换第二个钱包连接并打开该任务详情，点击“领取任务” | claimTask 成功；后端登记 CLAIM；任务变为 Claimed，显示领取者地址；按钮变为“提交成果” |
| 5 | 开发者点击“提交成果”，填写成果说明 / 仓库链接 / 附件后提交 | 后端保存不可变快照并返回 resultHash；前端将 resultHash 原样传入 submitWork；登记 SUBMIT 并关联 snapshotId；任务变为 Submitted，显示审核期（约 3 天） |
| 6 | 发布者打开该任务，点击“验收通过并支付赏金”并确认 | approveWork 成功；任务变为 Completed；PostgreSQL/MySQL 与链上事件同步；开发者 mUSDC 余额增加（可在 MetaMask 或 /user/assets 查看） |
| 7 | 另准备一个 Submitted 任务：切换回发布者 / 开发者，在审核期内点击“发起争议”，填写原因与证据 | openDispute 成功；任务变为 Disputed，赏金冻结；后端登记 OPEN_DISPUTE；可在任务详情看到证据 hash 与 txHash |
| 8 | 进入 DAO：切换治理账号，委托给自己；打开“发起提案”，选择争议任务并设置开发者分账比例（0–100%），提交 | 达到 100 BOUNTY 提案门槛后成功调用 proposeDisputeResolution；提案出现在 DAO 列表并进入投票期 |
| 9 | 打开提案详情，点击支持 / 反对 / 弃权并确认；其他治理账号继续投票 | castVote 成功；票数、法定票数进度与个人投票记录更新；不可重复投票 |
| 10 | 投票期结束并满足条件后，点击“执行提案” | execute 使用原始 targets / values / calldatas / descriptionHash；Governor 调用 BountyEscrow.resolveDispute；任务变为 Resolved，按比例分账；后端同步 DisputeResolved |
| 11 | 进入 AMM：输入数量查看报价与价格影响，选择滑点，点击兑换并确认授权 + swap | 余额与储备变化，历史记录新增；价格走势更新；无池、过期、滑点超限时应显示失败原因 |
| 12 | AMM 流动性 Tab：按比例添加流动性；再用 25% / 50% / 75% / 100% 移除流动性 | 获得 / 销毁 LP，余额变化与储备变化正确；历史记录新增 |
| 13 | 进入质押：质押 BOUNTY（先 approve），等待后领取收益，再解除质押 | stakedBalance / earned / 历史记录更新；领取收益由奖励池真实支付 |
| 14 | 进入个人中心与链上数据 | 资产、任务、交易、质押、DAO 记录与图表更新；链上事件 / 交易登记同步显示；sync 状态正常 |
| 15 | 异常场景：钱包拒签、切错链、余额不足、重复登记、后端关闭、旧 JWT、无权限文件 | 对应提示出现；不显示成功；PENDING / REORGED 状态不会被当作成功 |

### 第 7 步：跨机器 / 局域网访问（可选）

当前后端默认只监听本机，前端与后端默认同机联调。如果要在另一台电脑访问：

1. 后端设置 FRONTEND_ORIGINS 为实际前端来源（逗号分隔，无结尾斜线），例如 http://192.168.1.20:5173。
2. 前端 VITE_API_BASE_URL 改为后端电脑的局域网地址，例如 http://192.168.1.10:8080/api，并重启前端。
3. 后端需要允许局域网访问（按 Spring Boot 配置 SERVER_ADDRESS=0.0.0.0 或使用反向代理），并放行防火墙 8080 端口；MySQL 3306 不要暴露到局域网。
4. RPC 由后端和 MetaMask 各自访问；Sepolia 用公共/自建 RPC，本地 Hardhat 节点只监听本机 8545，不适合跨机直接使用。

### 第 8 步：常见问题排查

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| 前端仍是“演示模式” | 后端未启动 / 地址错 / CORS | 访问 http://localhost:8080/api/health；确认 .env.local 的 VITE_API_BASE_URL 以 /api 结尾；FRONTEND_ORIGINS 包含 http://localhost:5173；然后在顶栏菜单点“切换到实时后端” |
| 401 / 登录过期 | JWT 2 小时过期，或切换了钱包 / 部署 | 重新连接并签名；前端会在 401 时清理 token；切换钱包后需要重新登录 |
| 钱包链不匹配 | MetaMask 不在 11155111 或还未添加网络 | 点击连接时允许自动切换/添加网络；本地 Hardhat 用 31337 + http://127.0.0.1:8545；必要时在 MetaMask 手动添加 |
| createTask 失败 | mUSDC 余额或授权不足、金额精度、截止时间已过 | 检查余额；mUSDC 6 位精度（100 mUSDC = 100000000）；确认 approve 成功且截止时间在未来 |
| 交易一直 PENDING | 等待确认数或后端无法访问 RPC | 查看 /chain/sync-status 与后端日志；确认 CHAIN_SYNC_ENABLED=true、SEPOLIA_RPC_URL 可访问；超过 60 秒可稍后在链上数据页查看 |
| caughtUp=false 且列表少 | 后端正在补扫历史区块 | 等待同步完成；不要把同步中的空列表当作最终结果 |
| 503 CONFIG_NOT_READY / CHAIN_UNAVAILABLE | RPC 不可用或部署清单错误 | 检查 DEPLOYMENT_MANIFEST / SEPOLIA_RPC_URL；确认后端启动目录和契约地址与前端一致 |
| 页面显示“仅链上” | 链上任务没有当前 MySQL 业务资料（offchainTaskId=null） | 属于正常展示：保留链上事实，不编造标题和描述；完整业务任务仍在任务大厅 |
| 重复登记返回 409 | 同一 txHash 与不同任务 / action / 快照冲突 | 刷新任务与交易状态，不要重复登记同一交易；检查钱包交易历史 |
| 前端构建提示 ECharts chunk 过大 | ECharts 一次性打包约 1.1 MB | 属于提示而非错误；课程演示可忽略，后续可按需引入图表类型 |

## 四、方案 B：本地 Hardhat 全链路（可选，用于离线演示）

此方案不依赖 Sepolia 网络，但需要同时改动后端与前端的链配置。仓库的默认联调方案仍是 Sepolia。

### 第 1 步：启动本地节点并部署全部合约

打开第一个 PowerShell：

~~~powershell
Set-Location D:\decentralized-bounty-platform\contracts
npm ci
npm run node:local
~~~

保持该窗口运行。打开第二个 PowerShell：

~~~powershell
Set-Location D:\decentralized-bounty-platform\contracts
npm run deploy:local:all
~~~

脚本会部署 MockUSDC、BountyToken、BountyGovernor、BountyEscrow、AMMFactory、AMMPair、AMMRouter、Staking、WETH，并生成 contracts/deployments/localhost/platform.json。默认参数：RPC http://127.0.0.1:8545，chainId 31337，AMM 初始储备 1,000 BOUNTY / 1,000 mUSDC，Staking 奖励池 100 BOUNTY。Hardhat 账户角色：账户 0 部署者/管理员；账户 1 发布者（500 mUSDC）；账户 2 领取者（500 mUSDC）；账户 3 治理演示（5,000 BOUNTY 且已自我委托）。

注意：每次重启 Hardhat 节点都会丢失链上状态，需要重新部署并更新后端与前端使用的清单；Hardhat 打印的私钥仅用于本地测试，绝不提交仓库。

### 第 2 步：后端切到本地链

准备独立的本地数据库（例如 bounty_platform_local），避免与 Sepolia 数据混用。PowerShell 中设置：

~~~powershell
$env:DB_URL='jdbc:mysql://localhost:3306/bounty_platform_local?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC'
$env:DB_USERNAME='你的数据库账号'
$env:DB_PASSWORD='你的数据库密码'
$env:JWT_SECRET=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$env:FRONTEND_ORIGINS='http://localhost:5173'
$env:LOCAL_RPC_URL='http://127.0.0.1:8545'
$env:DEPLOYMENT_MANIFEST='file:D:/decentralized-bounty-platform/contracts/deployments/localhost/platform.json'
$env:DEPLOYMENT_INSTANCE='local-20261226-1'
$env:CHAIN_CONFIRMATIONS='1'
Set-Location D:\decentralized-bounty-platform\backend
mvn spring-boot:run "-Dspring-boot.run.profiles=local"
~~~

确认 http://localhost:8080/api/config/network 返回 chainId 为 31337 且 contracts 为刚部署的本地地址；/chain/sync-status 中 caughtUp=true（本地区块很少，通常很快）。

### 第 3 步：前端切到本地链

在 frontend/.env.local 中设置：

~~~dotenv
VITE_API_BASE_URL=http://localhost:8080/api
VITE_CHAIN_ID=31337
VITE_RPC_URL=http://127.0.0.1:8545
VITE_CHAIN_NAME=Hardhat Local
VITE_DATA_MODE=live
~~~

然后重新启动前端：

~~~powershell
Set-Location D:\decentralized-bounty-platform\frontend
npm run dev
~~~

说明：实时模式下前端会自动把后端 /config/network 返回的合约地址应用到 CONTRACTS（无需手改代码）；也可以在 .env.local 中用 VITE_MOCK_USDC_ADDRESS、VITE_BOUNTY_ESCROW_ADDRESS 等变量显式覆盖（见 .env.example 注释）。如果不启动后端而坚持演示模式，默认合约地址为 Sepolia，此时需要自行在 .env.local 填写本地地址覆盖。MetaMask 若没有 31337 网络，连接时前端会尝试 wallet_addEthereumChain（RPC 需为浏览器可访问的 127.0.0.1:8545）。

### 第 4 步：MetaMask 导入本地账户

1. 在 MetaMask 手动添加网络或允许前端自动添加：网络名 Hardhat Local，RPC http://127.0.0.1:8545，Chain ID 31337，货币符号 ETH。
2. 从 npm run node:local 的输出中复制 Hardhat 测试账户私钥并导入 MetaMask（仅本机测试使用，切勿提交或用于真实资产）。
3. 账户 1 作为发布者，账户 2 作为领取者，账户 3 作为治理账号，按方案 A 第 6 步验收流程操作。本地链确认数为 1，交易几乎即时确认。
4. 若出现 nonce 或缓存问题：MetaMask 设置 → 高级 → 清除活动选项卡数据，然后重新连接登录；切换钱包或部署后必须重新登录 JWT。

## 五、三端对接关键约定

- 金额：全部以最小单位十进制字符串传输；mUSDC 6 位精度（100 mUSDC 传 "100000000"），BOUNTY 18 位精度；前端用 BigInt 计算，禁止用 Number 处理代币数量。
- 任务 ID：数据库 taskId 用于 HTTP 路径；链上 chainTaskId 用于合约调用，二者不能互换；metadataId 由后端生成并传入 createTask，resultHash / evidenceHash 由后端生成后原样使用。
- 交易：CREATE / CLAIM / SUBMIT / APPROVE / CLAIM_AFTER_REVIEW / CANCEL / REFUND_EXPIRED / OPEN_DISPUTE 需登记 txHash（SUBMIT / OPEN_DISPUTE 还要 snapshotId）；代币授权交易不计入任务业务交易。
- 交易状态：后端核验收据、发送者、目标、calldata、事件与确认数；PENDING 可继续等待，FAILED / REORGED 必须显示失败；超过 60 秒仍 PENDING 应提示稍后查看，不能当作成功。
- DAO：resolveDispute 只能由 Governor 调用，前端通过 Governor.propose / proposeDisputeResolution → castVote → execute 流程，不伪造普通用户 resolveDispute 交易；execute 必须沿用原始 targets / values / calldatas / descriptionHash。
- 认证：JWT 仅用于链下接口，不代替钱包签名；accessToken 有效期 2 小时；钱包切换、部署切换或 401 后清除旧 token 并重新登录。
- 网络：前后端与 MetaMask 必须使用同一部署清单与链 ID；Sepolia 默认地址见 src/config/network.ts 与 backend/docs/frontend-api.md；本地 Hardhat 使用 contracts/deployments/localhost/platform.json。

## 六、最终验收清单（三端）

- [ ] MySQL 数据库已创建，后端启动日志无异常，/api/health 返回 OK。
- [ ] /api/config/network 的 chainId、合约地址与前端部署一致；/api/chain/sync-status 的 caughtUp=true 且 lastError=null。
- [ ] 前端顶栏显示“实时后端”，钱包连接后能看到自己的地址；签名登录成功，401 可自动退出重新登录。
- [ ] 发布任务：草稿、附件、approve、createTask、交易确认、任务大厅展示全部成功。
- [ ] 第二个账号领取、提交成果、发布者验收支付成功，双方余额变化正确。
- [ ] 取消任务、过期退款、审核期满领取、发起争议分别在对应状态验证成功。
- [ ] DAO 委托、发起提案、投票、执行提案成功，任务变为 Resolved 且分账金额正确。
- [ ] AMM 兑换、添加流动性、移除流动性、历史记录与余额变化正确。
- [ ] Staking 质押、领取收益、解除质押、历史记录正确。
- [ ] 个人中心资料、资产、我的任务、交易、质押、DAO 记录与图表更新正确。
- [ ] 链上数据页显示事件、链上任务、交易登记，刷新同步正常。
- [ ] 钱包拒签、错误网络、余额不足、重复登记、RPC 断开、旧 JWT、无权限文件均有清晰提示且不误报成功。
