import assert from "node:assert/strict";
import { id, parseUnits } from "ethers";
import { network } from "hardhat";

const { ethers } = await network.create();
const [publisher, worker, outsider, arbitrator] = await ethers.getSigners();
const cash = await ethers.deployContract("MockUSDC");
await cash.waitForDeployment();
const escrow = await ethers.deployContract("BountyEscrow", [
  cash.target,
  arbitrator.address,
]);
await escrow.waitForDeployment();

const bounty = parseUnits("100", 6);
const evidence = id("dispute evidence");
const result = id("submitted work");
await (await cash.approve(escrow.target, 6n * bounty)).wait();

async function time() {
  return (await ethers.provider.getBlock("latest"))!.timestamp;
}

async function mineAt(timestamp: number) {
  await ethers.provider.send("evm_setNextBlockTimestamp", [timestamp]);
  await ethers.provider.send("evm_mine", []);
}

async function createTask(key: string, deadline: number) {
  const metadataId = id(key);
  const tx = await escrow.createTask(metadataId, bounty, deadline);
  const receipt = await tx.wait();
  const event = receipt!.logs
    .filter((log) => log.address === escrow.target)
    .map((log) => escrow.interface.parseLog(log))
    .find((log) => log?.name === "TaskCreated");
  assert.ok(event);
  const [taskId, creator, draft, amount, due] = event.args;
  assert.equal(creator, publisher.address);
  assert.equal(draft, metadataId);
  assert.equal(amount, bounty);
  assert.equal(due, BigInt(deadline));
  assert.equal(await escrow.taskByMetadata(publisher.address, metadataId), taskId);
  return taskId as bigint;
}

async function submit(taskId: bigint) {
  await (await escrow.connect(worker).claimTask(taskId)).wait();
  await (await escrow.connect(worker).submitWork(taskId, result)).wait();
}

const firstDeadline = (await time()) + 3600;
await assert.rejects(
  escrow.connect(outsider).createTask.staticCall(id("not funded"), bounty, firstDeadline),
  /ERC20InsufficientAllowance/,
);
assert.equal(await escrow.taskCount(), 0n);

const normal = await createTask("normal", firstDeadline);
assert.equal(await cash.balanceOf(escrow.target), bounty);
await assert.rejects(
  escrow.createTask.staticCall(id("normal"), bounty, firstDeadline),
  /MetadataAlreadyUsed/,
);
await assert.rejects(escrow.claimTask.staticCall(normal), /Unauthorized/);
await (await escrow.connect(worker).claimTask(normal)).wait();
await assert.rejects(escrow.cancelTask.staticCall(normal), /InvalidState/);
await assert.rejects(
  escrow.connect(outsider).submitWork.staticCall(normal, result),
  /Unauthorized/,
);
await (await escrow.connect(worker).submitWork(normal, result)).wait();
assert.equal((await escrow.getTask(normal)).resultHash, result);
await assert.rejects(escrow.connect(worker).approveWork.staticCall(normal), /Unauthorized/);
await (await escrow.approveWork(normal)).wait();
assert.equal(await cash.balanceOf(worker.address), bounty);
await assert.rejects(escrow.approveWork.staticCall(normal), /InvalidState/);

const cancelled = await createTask("cancelled", (await time()) + 3600);
const beforeCancellation = await cash.balanceOf(publisher.address);
await assert.rejects(escrow.connect(outsider).cancelTask.staticCall(cancelled), /Unauthorized/);
await (await escrow.cancelTask(cancelled)).wait();
assert.equal(await cash.balanceOf(publisher.address), beforeCancellation + bounty);

const expiry = (await time()) + 3600;
const expired = await createTask("expired", expiry);
await (await escrow.connect(worker).claimTask(expired)).wait();
await assert.rejects(escrow.refundExpired.staticCall(expired), /DeadlineNotReached/);
await mineAt(expiry);
await assert.rejects(
  escrow.connect(worker).submitWork.staticCall(expired, result),
  /DeadlineReached/,
);
const beforeRefund = await cash.balanceOf(publisher.address);
await (await escrow.connect(outsider).refundExpired(expired)).wait();
assert.equal(await cash.balanceOf(publisher.address), beforeRefund + bounty);

const review = await createTask("review", (await time()) + 3600);
await submit(review);
await assert.rejects(escrow.connect(worker).claimAfterReview.staticCall(review), /DeadlineNotReached/);
await mineAt(Number((await escrow.getTask(review)).reviewEndsAt));
await assert.rejects(escrow.openDispute.staticCall(review, evidence), /DeadlineReached/);
await (await escrow.connect(worker).claimAfterReview(review)).wait();
assert.equal(await cash.balanceOf(worker.address), 2n * bounty);

const disputed = await createTask("disputed", (await time()) + 3600);
await submit(disputed);
await assert.rejects(escrow.connect(outsider).openDispute.staticCall(disputed, evidence), /Unauthorized/);
await (await escrow.openDispute(disputed, evidence)).wait();
await mineAt(Number((await escrow.getTask(disputed)).reviewEndsAt));
await assert.rejects(escrow.approveWork.staticCall(disputed), /InvalidState/);
await assert.rejects(escrow.connect(worker).claimAfterReview.staticCall(disputed), /InvalidState/);
await assert.rejects(escrow.resolveDispute.staticCall(disputed, 6000), /Unauthorized/);
await assert.rejects(escrow.connect(arbitrator).resolveDispute.staticCall(disputed, 10001), /InvalidSplit/);
const beforeResolution = await cash.balanceOf(publisher.address);
await (await escrow.connect(arbitrator).resolveDispute(disputed, 6000)).wait();
assert.equal(await cash.balanceOf(worker.address), 2n * bounty + parseUnits("60", 6));
assert.equal(await cash.balanceOf(publisher.address), beforeResolution + parseUnits("40", 6));
assert.equal(await cash.balanceOf(escrow.target), 0n);
await assert.rejects(escrow.connect(arbitrator).resolveDispute.staticCall(disputed, 6000), /InvalidState/);

console.log("PASS bounty escrow funding, task linkage, review, refunds and dispute settlement");
