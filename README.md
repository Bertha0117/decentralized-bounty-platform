# decentralized-bounty-platform
A decentralized bounty platform built on Ethereum, featuring smart contract-based task escrow, AMM token swapping, liquidity provision, staking rewards, and DAO governance. Developed with Vue 3, Spring Boot, Solidity, and MySQL.

## 合约交付与联调

前端、Spring Boot/Web3j 和测试同学从[合约模块交接](contracts/docs/合约模块交接.md)开始。文档包含启动步骤、接口与事件、链上和链下任务的关联方式，以及联调用例。

- [合约 ABI](contracts/abi/)
- [本地统一部署](contracts/docs/本地统一部署与联调.md)
- [赏金托管](contracts/docs/核心赏金托管接口.md)
- [治理与争议结算](contracts/docs/治理与争议结算接口.md)
- [AMM 和质押](contracts/docs/合约接口与事件.md)

## Smart contracts

The Solidity contracts use Hardhat 3. Install Node.js 22.13.0 or a later supported LTS release with npm. From the repository root, run:

```sh
cd contracts
npm ci
npm run build
npm test
```
