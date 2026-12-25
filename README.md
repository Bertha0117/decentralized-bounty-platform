# decentralized-bounty-platform
A decentralized bounty platform built on Ethereum, featuring smart contract-based task escrow, AMM token swapping, liquidity provision, staking rewards, and DAO governance. Developed with Vue 3, Spring Boot, Solidity, and MySQL.

## Smart contracts

The Solidity contracts use Foundry. From the repository root, run:

```sh
cd contracts
forge build
forge test
```

`BountyEscrow` is the starting point for bounty escrow. The initial test checks deployment.
