import assert from "node:assert/strict";
import { network } from "hardhat";
import { MaxUint256, ZeroAddress } from "ethers";
const { ethers } = await network.create();
const [alice, bob] = await ethers.getSigners();
const unit = 10n ** 18n,
  usd = 10n ** 6n,
  year = 365 * 86400;
const deploy = async (name: string, ...args: unknown[]) => {
  const instance = await ethers.deployContract(name, args);
  await instance.waitForDeployment();
  return instance;
};
const send = async (tx: any) => (await tx).wait();
const next = async (time: number) =>
  ethers.provider.send("evm_setNextBlockTimestamp", [time]);
const at = async (time: number) => {
  await next(time);
  await ethers.provider.send("evm_mine", []);
};
const bounty = await deploy("TestToken", 18),
  cash = await deploy("TestToken", 6);
const a = await bounty.getAddress(),
  b = await cash.getAddress();
const factory = await deploy("AMMFactory"),
  router = await deploy("AMMRouter", factory.target);
await assert.rejects(factory.createPair(a, a), /InvalidTokens/);
await assert.rejects(factory.createPair(a, ZeroAddress), /InvalidTokens/);
await assert.rejects(router.getReserves(a, b), /MissingPair/);
await send(factory.createPair(a, b));
await assert.rejects(factory.createPair(b, a), /PairExists/);
const pair = await ethers.getContractAt("AMMPair", await factory.getPair(b, a));
assert.equal(await factory.getPair(a, b), pair.target);
assert.equal(await factory.allPairsLength(), 1n);
console.log("PASS factory: validation, reverse lookup and uniqueness");
for (const token of [bounty, cash])
  await send(token.approve(router.target, MaxUint256));
const deadline = MaxUint256;
await assert.rejects(
  router.addLiquidity(a, b, 1, 1, 0, 0, deadline),
  /InsufficientLiquidity/,
);
assert.equal(
  await router.previewLiquidity(a, b, 1000n * unit, 1000n * usd),
  10n ** 15n - 1000n,
);
await send(
  router.addLiquidity(a, b, 1000n * unit, 1000n * usd, 0, 0, deadline),
);
assert.equal(await pair.totalSupply(), 10n ** 15n);
assert.equal(await pair.balanceOf(alice.address), 10n ** 15n - 1000n);
await assert.rejects(
  router.addLiquidity(a, b, unit, 2n * usd, unit, 2n * usd, deadline),
  /Slippage/,
);
await send(router.addLiquidity(b, a, 100n * usd, 200n * unit, 0, 0, deadline));
assert.deepEqual(Array.from(await router.getReserves(a, b)), [
  1100n * unit,
  1100n * usd,
]);
console.log("PASS LP: initial lock, proportional add and minimum amounts");
await assert.rejects(
  router.swapExactTokensForTokens(a, b, unit, 1, 1),
  new RegExp("Expired|" + ethers.id("Expired()").slice(0, 10)),
);
await assert.rejects(
  router.swapExactTokensForTokens(a, b, 0, 0, deadline),
  new RegExp("InvalidAmount|" + ethers.id("InvalidAmount()").slice(0, 10)),
);
for (const [src, dst, amount] of [
  [cash, bounty, 100n * usd],
  [bounty, cash, 30n * unit],
] as const) {
  const [x, y] = await router.getReserves(src.target, dst.target);
  const quoted = await router.getAmountOut(src.target, dst.target, amount);
  assert.equal(quoted, (amount * 997n * y) / (x * 1000n + amount * 997n));
  const before = await dst.balanceOf(alice.address);
  await assert.rejects(
    router.swapExactTokensForTokens(
      src.target,
      dst.target,
      amount,
      quoted + 1n,
      deadline,
    ),
    /Slippage/,
  );
  assert.equal(await src.balanceOf(pair.target), x);
  await send(
    router.swapExactTokensForTokens(
      src.target,
      dst.target,
      amount,
      quoted,
      deadline,
    ),
  );
  assert.equal((await dst.balanceOf(alice.address)) - before, quoted);
  const [u, v] = await router.getReserves(src.target, dst.target);
  assert.equal(u, x + amount);
  assert.equal(v, y - quoted);
  assert.ok(u * v >= x * y);
}
console.log(
  "PASS swap: both directions, fee, invariant, deadline and rollback",
);
await send(pair.approve(router.target, MaxUint256));
const shares = await pair.balanceOf(alice.address);
await assert.rejects(
  router.removeLiquidity(b, a, shares, MaxUint256, 0, deadline),
  /Slippage/,
);
assert.equal(await pair.balanceOf(alice.address), shares);
const [x, y] = await router.getReserves(b, a);
const supply = await pair.totalSupply();
await send(
  router.removeLiquidity(
    b,
    a,
    shares,
    (x * shares) / supply,
    (y * shares) / supply,
    deadline,
  ),
);
assert.equal(await pair.totalSupply(), 1000n);
assert.equal(await cash.balanceOf(pair.target), x - (x * shares) / supply);
assert.equal(await bounty.balanceOf(pair.target), y - (y * shares) / supply);
console.log(
  "PASS burn: reverse ordering, rollback and proportional redemption",
);
const pool = await deploy("Staking", a, 1000, alice.address);
await send(bounty.transfer(bob.address, 1000n * unit));
for (const user of [alice, bob])
  await send(bounty.connect(user).approve(pool.target, MaxUint256));
await assert.rejects(
  pool.connect(bob).fundRewards(unit),
  /OwnableUnauthorizedAccount/,
);
await assert.rejects(
  pool.stake(0),
  new RegExp("InvalidAmount|" + ethers.id("InvalidAmount()").slice(0, 10)),
);
await assert.rejects(
  pool.unstake(1),
  new RegExp("InvalidAmount|" + ethers.id("InvalidAmount()").slice(0, 10)),
);
await send(pool.fundRewards(100n * unit));
await send(pool.stake(100n * unit));
const t = Number(await pool.lastUpdate());
await next(t + year / 2);
await send(pool.stake(100n * unit));
await next(t + year);
await send(pool.unstake(100n * unit));
assert.equal(await pool.earned(alice.address), 15n * unit);
await next(t + year * 2);
await send(pool.unstake(100n * unit));
assert.equal(await pool.stakingDuration(alice.address), BigInt(year * 2));
assert.equal(await pool.earned(alice.address), 25n * unit);
await send(pool.claim());
await assert.rejects(
  pool.claim(),
  new RegExp("InvalidAmount|" + ethers.id("InvalidAmount()").slice(0, 10)),
);
assert.equal(await bounty.balanceOf(pool.target), 75n * unit);
console.log(
  "PASS staking: permissions, checkpoints, partial/full withdrawal and deferred claim",
);
const scarce = await deploy("Staking", a, 1000, alice.address);
for (const user of [alice, bob]) {
  await send(bounty.connect(user).approve(scarce.target, MaxUint256));
  await send(scarce.connect(user).stake(100n * unit));
}
await send(scarce.fundRewards(10n * unit));
const start = Number(await scarce.lastUpdate());
await at(start + year);
assert.equal(await scarce.availableRewards(), 0n);
for (const user of [bob, alice]) {
  assert.equal(await scarce.earned(user.address), 5n * unit);
  await send(scarce.connect(user).claim());
}
assert.equal(await bounty.balanceOf(scarce.target), 200n * unit);
await send(scarce.fundRewards(20n * unit));
assert.equal(await scarce.earned(alice.address), 0n);
await at(Number(await scarce.lastUpdate()) + year);
assert.equal(await scarce.earned(bob.address), 10n * unit);
for (const user of [bob, alice])
  await send(scarce.connect(user).unstake(100n * unit));
assert.equal(await bounty.balanceOf(scarce.target), 20n * unit);
console.log(
  "PASS budget: fair exhaustion, principal isolation and prospective refill",
);

// 新建独立池，把意外转账与实际交易输入分开核算。
const registry = await deploy("AMMFactory");
const entry = await deploy("AMMRouter", registry.target);
await send(registry.createPair(b, a));
const lp = await ethers.getContractAt("AMMPair", await registry.getPair(a, b));
for (const asset of [cash, bounty])
  await send(asset.approve(entry.target, MaxUint256));
await send(entry.addLiquidity(a, b, 1000n * unit, 1000n * usd, 0, 0, deadline));
await assert.rejects(lp.transfer(lp.target, 1), /InvalidRecipient/);
const holding = await lp.balanceOf(alice.address);
await assert.rejects(
  entry.removeLiquidity(a, b, 0, 0, 0, deadline),
  /InvalidAmount/,
);
await assert.rejects(
  entry.removeLiquidity(a, b, 1, 0, 0, 1),
  /Expired|203d82d8/,
);
await assert.rejects(
  entry.addLiquidity(a, b, unit, usd, 0, 0, 1),
  /Expired|203d82d8/,
);
await send(lp.approve(entry.target, holding));
await send(entry.removeLiquidity(a, b, holding / 2n, 0, 0, deadline));
assert.equal(await lp.balanceOf(alice.address), holding - holding / 2n);
assert.equal(await lp.balanceOf(entry.target), 0n);
console.log(
  "PASS redemption: exact shares, zero, direct transfer and deadlines",
);

await send(cash.transfer(lp.target, 5n * usd));
const expected = await entry.getAmountOut(b, a, usd);
const initial = await bounty.balanceOf(alice.address);
const receipt = await send(
  entry.swapExactTokensForTokens(b, a, usd, expected, deadline),
);
assert.equal((await bounty.balanceOf(alice.address)) - initial, expected);
const swapLog = receipt.logs
  .filter((log: any) => log.address === lp.target)
  .map((log: any) => lp.interface.parseLog(log))
  .find((log: any) => log?.name === "Swap");
assert.deepEqual(Array.from(swapLog.args), [alice.address, b, usd, expected]);
for (const asset of [cash, bounty]) {
  assert.equal(await asset.balanceOf(entry.target), 0n);
  assert.equal(await asset.allowance(entry.target, lp.target), 0n);
}
console.log(
  "PASS accounting: donation isolation, event fields and allowance cleanup",
);

const timed = await deploy("Staking", a, 1000, alice.address);
await send(bounty.approve(timed.target, MaxUint256));
await send(timed.fundRewards(20n * unit));
await send(timed.stake(100n * unit));
const epoch = Number(await timed.lastUpdate());
await next(epoch + 1);
await send(timed.fundRewards(unit));
await next(epoch + year);
await send(timed.unstake(100n * unit));
assert.equal(await timed.earned(alice.address), 10n * unit);
await next(epoch + year + 100);
await send(timed.stake(unit));
await at(epoch + year + 110);
assert.equal(await timed.stakingDuration(alice.address), BigInt(year + 10));
await send(timed.transferOwnership(bob.address));
assert.equal(await timed.owner(), alice.address);
await send(timed.connect(bob).acceptOwnership());
assert.equal(await timed.owner(), bob.address);
await assert.rejects(timed.fundRewards(unit), /OwnableUnauthorizedAccount/);
console.log(
  "PASS staking: split-year precision, idle time and ownership handoff",
);
