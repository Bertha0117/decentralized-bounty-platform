import assert from "node:assert/strict";
import { parseUnits, MaxUint256 } from "ethers";
import { network } from "hardhat";

const { ethers } = await network.create();
const [deployer, holder] = await ethers.getSigners();

const bounty = await ethers.deployContract("BountyToken");
const cash = await ethers.deployContract("MockUSDC");
await bounty.waitForDeployment();
await cash.waitForDeployment();

const bountySupply = parseUnits("100000", 18);
const cashSupply = parseUnits("100000", 6);

assert.equal(await bounty.decimals(), 18n);
assert.equal(await bounty.totalSupply(), bountySupply);
assert.equal(await bounty.balanceOf(deployer.address), bountySupply);
assert.equal(bounty.interface.hasFunction("mint(address,uint256)"), false);
assert.equal(await cash.decimals(), 6n);
assert.equal(await cash.totalSupply(), cashSupply);
assert.equal(await cash.balanceOf(deployer.address), cashSupply);
assert.equal(await cash.owner(), deployer.address);

const extraCash = parseUnits("50", 6);
await assert.rejects(
  cash.connect(holder).mint.staticCall(holder.address, extraCash),
  /OwnableUnauthorizedAccount/,
);
await (await cash.mint(holder.address, extraCash)).wait();
assert.equal(await cash.balanceOf(holder.address), extraCash);
assert.equal(await cash.totalSupply(), cashSupply + extraCash);

const factory = await ethers.deployContract("AMMFactory");
await factory.waitForDeployment();
const router = await ethers.deployContract("AMMRouter", [factory.target]);
await router.waitForDeployment();
await (await factory.createPair(bounty.target, cash.target)).wait();

const initialBounty = parseUnits("1000", 18);
const initialCash = parseUnits("1000", 6);
await (await bounty.approve(router.target, initialBounty)).wait();
await (await cash.approve(router.target, initialCash)).wait();
await (
  await router.addLiquidity(
    bounty.target,
    cash.target,
    initialBounty,
    initialCash,
    initialBounty,
    initialCash,
    MaxUint256,
  )
).wait();
assert.deepEqual(
  Array.from(await router.getReserves(bounty.target, cash.target)),
  [initialBounty, initialCash],
);

const bought = await router.getAmountOut(cash.target, bounty.target, extraCash);
assert.ok(bought > 0n);
await (await cash.connect(holder).approve(router.target, extraCash)).wait();
await (
  await router.connect(holder).swapExactTokensForTokens(
    cash.target,
    bounty.target,
    extraCash,
    bought,
    MaxUint256,
  )
).wait();
assert.equal(await bounty.balanceOf(holder.address), bought);
assert.equal(await bounty.getVotes(holder.address), 0n);

const staking = await ethers.deployContract("Staking", [
  bounty.target,
  1000,
  deployer.address,
]);
await staking.waitForDeployment();

const rewards = parseUnits("100", 18);
await (await bounty.approve(staking.target, rewards)).wait();
await (await staking.fundRewards(rewards)).wait();

await (await bounty.connect(holder).delegate(holder.address)).wait();
const snapshot = await bounty.clock();
assert.equal(await bounty.getVotes(holder.address), bought);

await (await bounty.connect(holder).approve(staking.target, bought)).wait();
await (await staking.connect(holder).stake(bought)).wait();
assert.equal(await bounty.getVotes(holder.address), 0n);
assert.equal(await bounty.getVotes(staking.target), 0n);
assert.equal(await bounty.getPastVotes(holder.address, snapshot), bought);
assert.equal(await bounty.getPastTotalSupply(snapshot), bountySupply);
assert.equal(await bounty.balanceOf(staking.target), rewards + bought);

await (await staking.connect(holder).unstake(bought)).wait();
assert.equal(await bounty.getVotes(holder.address), bought);
assert.equal(await bounty.totalSupply(), bountySupply);

console.log("PASS token issuance, mint permissions, liquidity, swap, staking and voting snapshots");
