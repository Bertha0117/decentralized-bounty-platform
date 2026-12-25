# decentralized-bounty-platform
A decentralized bounty platform built on Ethereum, featuring smart contract-based task escrow, AMM token swapping, liquidity provision, staking rewards, and DAO governance. Developed with Vue 3, Spring Boot, Solidity, and MySQL.

## Smart contracts

The Solidity contracts use Hardhat 3. Install Node.js 22.13.0 or a later supported LTS release with npm. From the repository root, run:

```sh
cd contracts
npm ci
npm run build
npm test
```

`BountyEscrow` is the starting point for bounty escrow. The initial test checks deployment.

See [DeFi contracts, integration and tests](contracts/docs/DeFi设计说明.md) for the AMM and staking modules.
