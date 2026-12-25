import assert from "node:assert/strict";
import { id, parseUnits, toQuantity } from "ethers";
import { network } from "hardhat";

const { ethers } = await network.create();
const [publisher, worker, proposer, voter, executor] = await ethers.getSigners();

const bounty = await ethers.deployContract("BountyToken");
const cash = await ethers.deployContract("MockUSDC");
await bounty.waitForDeployment();
await cash.waitForDeployment();
const governor = await ethers.deployContract("BountyGovernor", [bounty.target]);
await governor.waitForDeployment();
const escrow = await ethers.deployContract("BountyEscrow", [cash.target, governor.target]);
await escrow.waitForDeployment();

const workerBps = 6000;
const smallBalance = parseUnits("100", 18);
const largeBalance = parseUnits("5000", 18);
const reward = parseUnits("100", 6);

await (await bounty.transfer(proposer.address, smallBalance)).wait();
await (await bounty.transfer(voter.address, largeBalance)).wait();
await (await bounty.connect(proposer).delegate(proposer.address)).wait();
await (await bounty.connect(voter).delegate(voter.address)).wait();

const deadline = (await ethers.provider.getBlock("latest"))!.timestamp + 3600;
await (await cash.approve(escrow.target, reward)).wait();
await (await escrow.createTask(id("governance demo"), reward, deadline)).wait();
const taskId = await escrow.taskCount();
await assert.rejects(
  governor.connect(proposer).proposeDisputeResolution.staticCall(escrow.target, taskId, workerBps, "Too early"),
  /TaskNotDisputed/,
);
await (await escrow.connect(worker).claimTask(taskId)).wait();
await (await escrow.connect(worker).submitWork(taskId, id("work"))).wait();
await (await escrow.openDispute(taskId, id("evidence"))).wait();

await assert.rejects(escrow.connect(executor).resolveDispute.staticCall(taskId, workerBps), /Unauthorized/);
await assert.rejects(
  governor.connect(executor).proposeDisputeResolution.staticCall(escrow.target, taskId, workerBps, "No votes"),
  /GovernorInsufficientProposerVotes/,
);
await assert.rejects(
  governor.connect(proposer).proposeDisputeResolution.staticCall(escrow.target, taskId, 10001, "Bad split"),
  /InvalidWorkerShare/,
);

const targets = [escrow.target];
const values = [0n];
const calldatas = [escrow.interface.encodeFunctionData("resolveDispute", [taskId, workerBps])];

async function propose(description: string) {
  const tx = await governor.connect(proposer).proposeDisputeResolution(
    escrow.target,
    taskId,
    workerBps,
    description,
  );
  const receipt = await tx.wait();
  const event = receipt!.logs
    .filter((log) => log.address === governor.target)
    .map((log) => governor.interface.parseLog(log))
    .find((log) => log?.name === "ProposalCreated");
  assert.ok(event);
  const descriptionHash = id(description);
  const proposalId = await governor.hashProposal(targets, values, calldatas, descriptionHash);
  assert.equal(event.args.proposalId, proposalId);
  assert.equal(event.args.proposer, proposer.address);
  assert.equal(event.args.calldatas[0], calldatas[0]);
  return { proposalId, descriptionHash };
}

async function mineTo(block: bigint) {
  const current = BigInt(await ethers.provider.getBlockNumber());
  if (block > current) {
    await ethers.provider.send("hardhat_mine", [toQuantity(block - current)]);
  }
}

const defeated = await propose("Pay 60% to the worker, first ballot");
await mineTo((await governor.proposalSnapshot(defeated.proposalId)) + 1n);
await (await governor.connect(proposer).castVote(defeated.proposalId, 1)).wait();
await mineTo((await governor.proposalDeadline(defeated.proposalId)) + 1n);
assert.equal(await governor.state(defeated.proposalId), 3n); // Defeated
await assert.rejects(
  governor.execute.staticCall(targets, values, calldatas, defeated.descriptionHash),
  /GovernorUnexpectedProposalState/,
);
assert.equal(await cash.balanceOf(escrow.target), reward);

const passed = await propose("Pay 60% to the worker, second ballot");
await assert.rejects(
  governor.execute.staticCall(targets, values, calldatas, passed.descriptionHash),
  /GovernorUnexpectedProposalState/,
);
const snapshot = await governor.proposalSnapshot(passed.proposalId);
await mineTo(snapshot + 1n);
assert.equal(await governor.quorum(snapshot), parseUnits("4000", 18));

await (await bounty.connect(voter).transfer(executor.address, largeBalance)).wait();
assert.equal(await bounty.getVotes(voter.address), 0n);
await (await governor.connect(voter).castVote(passed.proposalId, 1)).wait();
await (await governor.connect(proposer).castVote(passed.proposalId, 0)).wait();
await assert.rejects(
  governor.connect(voter).castVote.staticCall(passed.proposalId, 1),
  /GovernorAlreadyCastVote/,
);
assert.deepEqual(Array.from(await governor.proposalVotes(passed.proposalId)), [
  smallBalance,
  largeBalance,
  0n,
]);

await mineTo((await governor.proposalDeadline(passed.proposalId)) + 1n);
assert.equal(await governor.state(passed.proposalId), 4n); // Succeeded
const publisherBalance = await cash.balanceOf(publisher.address);
await (await governor.connect(executor).execute(targets, values, calldatas, passed.descriptionHash)).wait();
assert.equal(await governor.state(passed.proposalId), 7n); // Executed
assert.equal((await escrow.getTask(taskId)).status, 8n); // Resolved
assert.equal(await cash.balanceOf(worker.address), parseUnits("60", 6));
assert.equal(await cash.balanceOf(publisher.address), publisherBalance + parseUnits("40", 6));
assert.equal(await cash.balanceOf(escrow.target), 0n);
await assert.rejects(
  governor.execute.staticCall(targets, values, calldatas, passed.descriptionHash),
  /GovernorUnexpectedProposalState/,
);

console.log("PASS proposal threshold, quorum, snapshot voting and DAO escrow settlement");
