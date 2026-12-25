# decentralized-bounty-platform

去中心化任务赏金与履约平台课程项目。项目规划使用 Vue 3、Spring Boot、MySQL 和 Solidity，包含任务赏金托管、DAO 仲裁、代币兑换和质押。

## 当前进度

小组目前只有智能合约开发在进行，前端、后端等工作尚未开始。本分支的 MockUSDC、BOUNTY、赏金托管、DAO 仲裁和 WETH已实现，并通过合约侧本地测试。统一部署脚本同时接入了组内已有的 AMM 和 Staking。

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
