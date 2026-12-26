# 完整后端 v0.4 测试报告

环境：Java 24.0.2、Maven 4.0.0-rc-5、Spring Boot 3.5.9，按Java 17编译。构建mvn package成功，产物bounty-backend-0.4.0.jar。

| 测试集 | 数量 | 结果 |
| --- | --- | --- |
| BusinessIntegrationTest | 11 | 通过 |
| ChainIndexIntegrationTest | 7 | 通过 |
| ContractReadServiceTest | 4 | 通过 |
| GovernanceIntegrationTest | 4 | 通过 |
| MySqlBusinessIntegrationTest | 11 | 通过 |
| MySqlChainIndexIntegrationTest | 7 | 通过 |
| RpcEscrowGatewayTest | 1 | 通过 |
| SepoliaIndexReadOnlyTest | 1 | 通过 |
| SepoliaReadOnlyTest | 1 | 通过 |
| TransactionFlowIntegrationTest | 3 | 通过 |
| TransactionVerifierTest | 7 | 通过 |
| 合计 | 57 | 0失败、0错误、0跳过 |

业务覆盖钱包签名、一次性挑战及并发消费、JWT和部署隔离、用户与文件权限、任务版本冲突与冻结、不可变快照、uint256范围、交易登记幂等。核验器覆盖未上链、确认不足、回退、错误发送者或参数、错误事件和非规范区块。索引覆盖断点、去重、同批发现新池、失败不推进游标、重组回滚重放、历史任务关联、统计和UTC逐日活动。查询覆盖金额精度、滑点整数舍入、合约一致区块、DAO原始执行参数和投票状态。

真实MySQL验证使用独立33307端口bounty_member4_test，执行V1/V2迁移及18项数据库测试，不指向本机正式库或原有其他数据库。Sepolia两项测试只读回放真实部署历史，确认任务1 Completed、任务2 Resolved、DAO提案Executed、池储备、质押及资产查询。本次没有发送链上交易。

源码经google-java-format整理。所有测试替身仅用于测试，正式应用使用Web3j和交接清单中的真实部署。普通mvn test默认跳过需环境配置的MySQL与Sepolia测试；全量复现按README设置专用测试数据库和RUN_SEPOLIA_READ_TEST=true，不能把测试库地址改为正式业务库。

Flyway提示MySQL 9.1高于其已测试版本范围，本次两版迁移及真实数据库测试通过。公共RPC受外部网络影响，暂时不可用时索引不推进，接口保留明确缓存或返回503。Maven4为预发布版本，团队可使用稳定Maven3.9。

成员5仍需执行真实新交易的三端联调，覆盖发布、领取、成果、支付、超期领取、取消、退款、争议、DAO、兑换与质押。自动化和只读链检查不替代这些联合验收。

正式本机数据库为Navicat连接db-platform下的bounty_platform，JWT通过当前Windows用户加密保存于被Git忽略的data目录。Start-Local.ps1已修复Windows PowerShell5.1的密钥模块兼容问题，密码仍只在本机终端输入。

## 实际本机启动验证

v0.4已安装到D盘项目，逐文件核对59份工程文件与测试版本一致，保留data和现有本机密钥。用户在启动窗口输入数据库密码后，正式本机库完成增量迁移，后端8080健康检查返回transactionVerification=IMPLEMENTED。14项真实HTTP检查全部通过，包括池储备、历史任务、提案、统计、匿名权限与分页边界。

实际接口已读到交接任务1 Completed、任务2 Resolved及Executed争议提案。历史累计支付1600000最小单位mUSDC，退款400000，与原始事件一致。历史任务没有链下草稿，offchainTaskId为null，按设计不编造业务记录。后台补扫从12410237持续推进，lastError为空。

合约目录保持未修改，未执行Git提交或推送。本机后端继续运行，测试专用33307实例在验证后关闭。

最终运行检查：2026-12-26T09:17:20Z已同步到区块12415482，observedHead=12415483，确认数2，caughtUp=true、lastError=null。此为检查时快照，后续持续自动扫描。
