# decentralized-bounty-platform

去中心化任务赏金与履约平台课程项目。项目规划使用 Vue 3、Spring Boot、MySQL 和 Solidity，包含任务赏金托管、DAO 仲裁、代币兑换和质押。

## 当前进度

合约模块已交付，成员4已完成backend目录全部后端，成员5负责前端、后端和合约三端联调。本分支的 MockUSDC、BOUNTY、赏金托管、DAO 仲裁和 WETH已实现，并通过合约侧本地测试。统一部署脚本同时接入了组内已有的 AMM 和 Staking。

## 合约交付

- [合约模块交接](contracts/docs/合约模块交接.md)汇总合约范围、参数约定和接口入口。
- [合约 ABI](contracts/abi/)包含九份 JSON ABI，克隆分支后即可使用。
- [本地统一部署](contracts/docs/本地统一部署与联调.md)说明如何生成当前节点的合约地址和 ABI 清单。

## 运行合约测试

使用 Node.js 22.13.0 或后续受支持的 LTS 版本，在仓库根目录执行：

```sh
cd contracts
npm ci
npm test
```

## Spring Boot后端

成员4业务后端位于[backend](backend/README.md)，已实现钱包登录、用户资料、文件、任务、快照、交易核验、事件索引、重组恢复、AMM、质押、DAO和统计，共37个HTTP操作，默认使用交接的Sepolia部署。

- [启动和配置](backend/README.md)
- [前端接口文档](backend/docs/frontend-api.md)
- [OpenAPI](backend/docs/frontend-api.openapi.json)
- [成员5对接](backend/docs/MEMBER5-HANDOFF.md)
- [测试报告](backend/docs/TEST-REPORT.md)

后端v0.4已通过57项全量测试。成员5按三端联调交接执行真实交易流程。正式启动使用backend/Start-Local.ps1配置本机MySQL连接并自动准备JWT密钥。现阶段API地址为http://localhost:8080/api，未公开到互联网。
