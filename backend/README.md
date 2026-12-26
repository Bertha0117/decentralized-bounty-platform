# 完整后端 v0.4

成员4负责全部后端，成员5负责三端联调。已实现钱包登录、JWT、用户资料、文件与私有访问、任务、成果与证据快照、交易核验、事件同步、重组恢复、AMM、质押、DAO、历史及统计，共37个HTTP操作。默认连接交接包中的Sepolia部署。

技术基线为Java 17、Spring Boot 3.5.9、Maven、MySQL、JdbcTemplate、Flyway、Spring Security及Web3j 4.12.3。源码以Java 17字节码编译，本次在本机Java 24.0.2和Maven 4.0.0-rc-5上构建。团队也可使用Maven 3.9系列。

## 启动

第一次建库和启动可按[图形客户端与本地启动说明](docs/首次建库与启动.md)操作。创建空库后运行`.\Start-Local.ps1`，在本机输入MySQL密码，JWT密钥会自动生成并用Windows用户加密保存。

在现有MySQL中创建专用数据库，推荐字符集utf8mb4，为应用配置可访问该库的账号。示例SQL如下，账号权限由数据库管理者按实际环境设置。

```sql
CREATE DATABASE bounty_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

进入backend目录，在PowerShell设置配置后启动。

```powershell
$env:DB_URL='jdbc:mysql://localhost:3306/bounty_platform?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC'
$env:DB_USERNAME='填写数据库账号'
$env:DB_PASSWORD='填写数据库密码'
$env:JWT_SECRET=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$env:FRONTEND_ORIGINS='http://localhost:5173'
mvn spring-boot:run
```

JWT_SECRET至少32字节。首次开发可按示例生成，正常使用应保存在自己的环境配置中，重启保留同一密钥以保持会话。JWT或密码不要提交仓库。`.env.example`只是配置参考，应用不会自动加载.env文件。

首次启动由Flyway自动建表。该数据库账号应有建表和索引权限，后续已有迁移不能直接修改，数据库变化新增后续迁移。当前V1和V2会创建含Flyway记录共14张表。

默认地址为http://localhost:8080/api。VS Code打开仓库根目录后，可在终端进入backend运行。Java主类为com.bounty.platform.BountyApplication。

## 环境变量

| 名称 | 默认值或用途 |
| --- | --- |
| DB_URL | 本机3306端口的bounty_platform |
| DB_USERNAME / DB_PASSWORD | 默认bounty_app和空密码，必须按实际数据库配置 |
| JWT_SECRET | 必填，至少32字节 |
| SERVER_PORT | 8080 |
| FRONTEND_ORIGINS | http://localhost:5173，多个来源用逗号分隔，无结尾斜线 |
| FILE_STORAGE | ./data/uploads，路径相对启动工作目录 |
| DEPLOYMENT_MANIFEST | classpath:deployments/sepolia/platform.json |
| SEPOLIA_RPC_URL | 交接README中的PublicNode示例地址 |
| CHAIN_READ_ENABLED | true。设false可运行登录、上传、创建草稿等独立功能，需要链上判断的操作返回503 |
| CHAIN_CONFIRMATIONS | Sepolia默认2，本地默认1，团队可修改 |
| CHAIN_SYNC_ENABLED | true，后台索引与交易核验任务 |
| CHAIN_SYNC_BATCH_SIZE | 500，每批区块数，范围1至2000 |
| CHAIN_SYNC_POLL_MS | 10000，扫描间隔毫秒 |

本地Hardhat开发使用`mvn spring-boot:run '-Dspring-boot.run.profiles=local'`，先设置LOCAL_RPC_URL、DEPLOYMENT_MANIFEST=file:本次部署清单绝对路径、独立DB_URL，以及DEPLOYMENT_INSTANCE。本地节点每次重置后改变DEPLOYMENT_INSTANCE，避免新旧链数据混用。前后端同时切换到本地部署，不能沿用Sepolia合约地址。

## 接口检查

```powershell
Invoke-RestMethod http://localhost:8080/api/health
Invoke-RestMethod http://localhost:8080/api/config/network
$request=@{walletAddress='0x1111111111111111111111111111111111111111';chainId='11155111'} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/auth/challenge -ContentType 'application/json' -Body $request
```

示例地址仅演示格式。真实登录使用自己的钱包，对后端message原样执行signMessage，再提交challengeId与signature。切换钱包或部署后重新登录。

完整HTTP字段见[接口文档](docs/frontend-api.md)，可导入工具的文件见[OpenAPI](docs/frontend-api.openapi.json)。

## 测试和打包

```powershell
mvn test
mvn package
java -jar target/bounty-backend-0.4.0.jar
```

普通mvn test运行H2业务测试和本机JSON-RPC模拟服务测试。测试替身只在测试类中注册，真实应用使用Sepolia只读适配器。

真实MySQL测试只针对专用测试库运行。测试会清空该库中的业务表，不能指向开发或共享数据。

```powershell
$env:MEMBER4_MYSQL_TEST_URL='jdbc:mysql://127.0.0.1:33307/bounty_member4_test?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC'
$env:MEMBER4_MYSQL_TEST_USER='专用测试账号'
$env:MEMBER4_MYSQL_TEST_PASSWORD='专用测试密码'
mvn test
```

设置RUN_SEPOLIA_READ_TEST=true可额外只读检查交接部署中任务1与2的真实状态。这会访问公共网络，无法访问时此项测试可能失败。它不发送交易。

## 数据同步与联调

后台从部署清单起始区块补扫已确认事件，持久化游标、区块hash和日志，发现重组自动回退并重建投影。新增池在发现PairCreated的同一批内补扫。交易核验同时检查链、发送者、to、完整calldata、receipt、事件和确认数。PENDING可继续等待，失败为FAILED，重组为REORGED，不按时间自动报成功。

首次启动查询GET /api/chain/sync-status。caughtUp=false表示历史补扫尚未完成，历史和统计响应也包含sync。RPC故障不推进游标，实时查询返回503或在明确支持缓存的接口保留缓存。平台历史仅覆盖当前部署、已同步范围，不能当成钱包全部交易历史。

历史链上任务缺少当前MySQL业务资料时保留为chain/tasks记录，offchainTaskId=null。不编造任务文字，PUBLIC业务任务列表仅展示完整业务记录。成员5按三端联调交接检查新交易流程，不需要补写后端索引或核验模块。

成果和证据快照采用SHA-256。合约只要求bytes32非零，前端直接使用后端摘要，不重新定义算法。已保存的canonicalJson和内容不可改，确认状态另行保存。

联调步骤见[前端联调](docs/FRONTEND-INTEGRATION.md)，成员5执行步骤见[三端联调交接](docs/MEMBER5-HANDOFF.md)，验证记录见[测试报告](docs/TEST-REPORT.md)。

依赖依据[Spring Boot发布说明](https://spring.io/blog/2025/12/18/spring-boot-3-5-9-available-now/)、[Web3j消息签名文档](https://docs.web3j.io/4.12.3/advanced/message_signing/)及[SIWE规范](https://eips.ethereum.org/EIPS/eip-4361)接入。

已打包的版本可以使用 `.\Start-Local.ps1 -DbUser root -UseBuiltJar` 快速启动。修改Java源码后先重新打包，或省略UseBuiltJar直接通过Maven启动当前源码。
