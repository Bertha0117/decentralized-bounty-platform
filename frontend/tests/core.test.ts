import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { parseUnits } from "ethers";
import { createSeedState, DEMO_PERSONAS, ADDR, musdc, bounty } from "@/data/seed";
import type { TaskTransactionResult } from "@/api";
import { isTokenExpired } from "@/api/client";
import { useDemoStore } from "@/stores/demo";
import { normalizeProposal, normalizeTask } from "@/services/normalize";
import { registerAndWaitForTask } from "@/services/taskTransaction";
import {
  getAmountOut,
  humanPrice,
  minAfterSlippage,
  previewLiquidity,
  priceImpactBps,
  quoteLiquidity,
} from "@/utils/amm";
import { bytes32FromText, formatTimeLeft, formatToken, parseToken, shortAddress, shortHash } from "@/utils/format";
import {
  canApproveWork,
  canClaimAfterReview,
  canCancelTask,
  canClaimTask,
  canOpenDispute,
  canRefundExpired,
  canSubmitWork,
} from "@/utils/task";

const now = Math.floor(Date.now() / 1000);

test("AMM: constant product quote, slippage and price impact", () => {
  const reserveMusdc = parseUnits("205000", 6);
  const reserveBounty = parseUnits("250000", 18);
  const amountIn = parseUnits("200", 6);
  const out = getAmountOut(amountIn, reserveMusdc, reserveBounty);
  assert.ok(out > parseUnits("242", 18), "output should be > 242 BOUNTY");
  assert.ok(out < parseUnits("244", 18), "output should be < 244 BOUNTY");
  assert.equal(minAfterSlippage(out, 50), (out * 9950n) / 10000n);
  const impact = priceImpactBps(amountIn, reserveMusdc, reserveBounty, out);
  assert.ok(impact > 0 && impact < 100, "price impact should be small positive bps");
  const price = humanPrice(reserveMusdc, 6, reserveBounty, 18);
  assert.ok(price > 0.8 && price < 0.84, "spot price ~0.82 mUSDC per BOUNTY");
});

test("AMM: liquidity matching and LP preview", () => {
  const rMusdc = parseUnits("205000", 6);
  const rBounty = parseUnits("250000", 18);
  const quote = quoteLiquidity(rMusdc, rBounty, parseUnits("100", 6), parseUnits("1000", 18));
  assert.equal(quote.amountA, parseUnits("100", 6));
  assert.ok(quote.amountB > parseUnits("121", 18) && quote.amountB < parseUnits("122", 18));
  const preview = previewLiquidity(rMusdc, rBounty, parseUnits("226000", 18), quote.amountA, quote.amountB);
  assert.ok(preview.minted > 0n);
  assert.ok(preview.shareBps > 0 && preview.shareBps < 1000);
});

test("format utilities handle token precision and display", () => {
  assert.equal(formatToken("100000000", 6, 2), "100.00");
  assert.equal(formatToken("120000000000000000000", 18, 0), "120");
  assert.equal(parseToken("120.5", 6).toString(), "120500000");
  assert.equal(parseToken("1,234.5", 18), parseUnits("1234.5", 18));
  assert.equal(shortAddress("0x7A3f4E1c9B2d5F6a8C0e1D3f5A7b9C21D4E6F021"), "0x7A3f…F021");
  assert.equal(shortHash("0x" + "a".repeat(64), 5), "0xaaaaa…aaaaa");
  assert.match(bytes32FromText("hello"), /^0x[0-9a-f]{64}$/);
  assert.match(formatTimeLeft(now + 90000), /^剩余 /);
  assert.match(formatTimeLeft(now - 60), /^已截止 /);
});

test("expired or malformed JWTs are detected before being attached", () => {
  const encode = (payload: Record<string, unknown>) => {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return header + "." + body + ".signature";
  };
  const token = encode({ exp: 2_000 });
  assert.equal(isTokenExpired(token, 1_999_000), false);
  assert.equal(isTokenExpired(token, 2_000_000), true);
  assert.equal(isTokenExpired("not-a-jwt", Date.now()), true);
});

test("live API IDs stay as strings and preserve DAO proposal precision", () => {
  const taskUuid = "7f75a8b1-4e2d-4f7f-9d10-123456789abc";
  const task = normalizeTask({
    id: taskUuid,
    chainTaskId: 42,
    metadataId: "0x" + "1".repeat(64),
    title: "UUID task",
    bountyAmount: "120000000",
    deadline: now + 3600,
    publisher: ADDR.publisher,
  });
  assert.equal(task.id, taskUuid);
  assert.equal(task.offchainTaskId, taskUuid);

  const associatedChainTask = normalizeTask({
    id: 42,
    offchainTaskId: taskUuid,
    chainTaskId: 42,
    metadataId: "0x" + "2".repeat(64),
    title: "Associated chain task",
    bountyAmount: "120000000",
    deadline: now + 3600,
    publisher: ADDR.publisher,
  });
  assert.equal(associatedChainTask.id, taskUuid);

  const proposalId = "1234567890123456789012345678901234567890";
  const proposal = normalizeProposal({
    proposalId,
    cachedState: "Active",
    description: "Precision-safe proposal",
    proposer: ADDR.governor,
    voteStart: 100,
    voteEnd: 200,
    targets: [],
    values: [],
    calldatas: [],
    votes: [
      {
        actor: ADDR.governor,
        txHash: "0x" + "b".repeat(64),
        blockTime: now,
        data: { voter: ADDR.governor, support: "1", weight: bounty("100") },
      },
    ],
  });
  assert.equal(proposal.id, proposalId);
  assert.equal(proposal.state, "Active");
  assert.equal(proposal.snapshotBlock, 100);
  assert.equal(proposal.deadlineBlock, 200);
  assert.match(proposal.title, /^治理提案 #/);
  assert.equal(proposal.title.includes(proposalId), false);
  assert.equal(proposal.votes[0].voter, ADDR.governor);
  assert.equal(proposal.votes[0].support, "for");
  assert.equal(proposal.votes[0].weight, bounty("100"));
});

test("task transaction registration only succeeds after backend confirmation", async () => {
  const tx = (status = "PENDING", failureReason: string | null = null): TaskTransactionResult => ({
    id: "registration-id",
    taskId: "task-uuid",
    action: "CLAIM",
    txHash: "0x" + "a".repeat(64),
    status,
    blockNumber: null,
    confirmations: 0,
    failureReason,
    createdAt: new Date().toISOString(),
  });
  const neverSleeps = async () => {};

  await assert.rejects(
    () =>
      registerAndWaitForTask(
        "task-uuid",
        "CLAIM",
        tx().txHash,
        undefined,
        {
          registerTaskTransaction: async () => {
            throw new Error("HTTP 500");
          },
          getTaskTransaction: async () => tx("CONFIRMED"),
        },
        { attempts: 1, intervalMs: 0, timeoutSeconds: 1, sleep: neverSleeps }
      ),
    /后端交易登记失败：HTTP 500/
  );

  await assert.rejects(
    () =>
      registerAndWaitForTask(
        "task-uuid",
        "CLAIM",
        tx().txHash,
        undefined,
        {
          registerTaskTransaction: async () => tx("PENDING"),
          getTaskTransaction: async () => tx("PENDING"),
        },
        { attempts: 2, intervalMs: 0, timeoutSeconds: 1, sleep: neverSleeps }
      ),
    /1 秒内未完成核验确认/
  );

  await assert.rejects(
    () =>
      registerAndWaitForTask(
        "task-uuid",
        "CLAIM",
        tx().txHash,
        undefined,
        {
          registerTaskTransaction: async () => tx("PENDING"),
          getTaskTransaction: async () => tx("FAILED", "事件与预期不符"),
        },
        { attempts: 1, intervalMs: 0, timeoutSeconds: 1, sleep: neverSleeps }
      ),
    /事件与预期不符/
  );

  const confirmed = await registerAndWaitForTask(
    "task-uuid",
    "CLAIM",
    tx().txHash,
    undefined,
    {
      registerTaskTransaction: async () => tx("PENDING"),
      getTaskTransaction: async () => tx("CONFIRMED"),
    },
    { attempts: 1, intervalMs: 0, timeoutSeconds: 1, sleep: neverSleeps }
  );
  assert.equal(confirmed.status, "CONFIRMED");
});

test("task action rules follow contract state machine", () => {
  const state = createSeedState();
  const t1 = state.tasks.find((t) => t.id === "1")!;
  assert.equal(canClaimTask(t1, ADDR.developer, now).allowed, true);
  assert.equal(canClaimTask(t1, ADDR.publisher, now).allowed, false, "publisher cannot claim own task");

  const t6 = state.tasks.find((t) => t.id === "6")!;
  assert.equal(canCancelTask(t6, ADDR.creator).allowed, true);
  assert.equal(canCancelTask(t6, ADDR.developer).allowed, false);

  const t7 = state.tasks.find((t) => t.id === "7")!;
  assert.equal(canRefundExpired(t7, now).allowed, true);
  assert.equal(canClaimTask(t7, ADDR.developer, now).allowed, false);

  const t2 = state.tasks.find((t) => t.id === "2")!;
  assert.equal(canSubmitWork(t2, ADDR.developer, now).allowed, true);
  assert.equal(canSubmitWork(t2, ADDR.publisher, now).allowed, false);

  const t3 = state.tasks.find((t) => t.id === "3")!;
  assert.equal(canApproveWork(t3, ADDR.publisher).allowed, true);
  assert.equal(canApproveWork(t3, ADDR.developer).allowed, false);
  assert.equal(canOpenDispute(t3, ADDR.publisher, now).allowed, true);
  assert.equal(canOpenDispute(t3, ADDR.developer, now).allowed, true);

  const t4 = state.tasks.find((t) => t.id === "4")!;
  assert.equal(canClaimAfterReview(t4, ADDR.developer, now).allowed, true);
  assert.equal(canOpenDispute(t4, ADDR.developer, now).allowed, false, "review period ended");
});

test("demo store: claim -> submit -> approve completes task and pays bounty", () => {
  setActivePinia(createPinia());
  const d = useDemoStore();
  d.resetDemo();
  const before = BigInt(d.balanceOf(ADDR.developer).musdc);
  const task = d.taskById("6")!;
  assert.equal(task.chainStatus, "Open");

  d.claimTask("6", ADDR.developer);
  assert.equal(d.taskById("6")!.chainStatus, "Claimed");
  assert.equal(d.taskById("6")!.worker, ADDR.developer);

  d.submitWork("6", ADDR.developer, {
    description: "已完成部署脚本与一键启动配置，并提交 README 与验证截图。",
    repositoryUrl: "https://github.com/example/deploy-scripts",
    fileNames: ["deploy.sh", "README.md"],
  });
  assert.equal(d.taskById("6")!.chainStatus, "Submitted");
  assert.equal(d.taskById("6")!.submissions.length, 1);
  assert.ok(d.taskById("6")!.reviewEndsAt && d.taskById("6")!.reviewEndsAt! > now);

  d.approveWork("6", ADDR.creator);
  assert.equal(d.taskById("6")!.chainStatus, "Completed");
  const after = BigInt(d.balanceOf(ADDR.developer).musdc);
  assert.equal(after - before, BigInt(task.bountyAmount));
});

test("demo store: cancel, expired refund and dispute -> execute arbitration", () => {
  setActivePinia(createPinia());
  const d = useDemoStore();
  d.resetDemo();

  d.cancelTask("6", ADDR.creator);
  assert.equal(d.taskById("6")!.chainStatus, "Cancelled");

  d.refundExpired("7", ADDR.publisher);
  assert.equal(d.taskById("7")!.chainStatus, "Expired");

  const devBefore = BigInt(d.balanceOf(ADDR.developer).musdc);
  const creatorBefore = BigInt(d.balanceOf(ADDR.creator).musdc);
  const p102 = d.proposalById("102")!;
  assert.equal(p102.state, "Succeeded");
  d.executeProposal("102", ADDR.governor);
  assert.equal(d.proposalById("102")!.state, "Executed");
  assert.equal(d.taskById("12")!.chainStatus, "Resolved");
  const task12Bounty = BigInt(d.taskById("12")!.bountyAmount);
  assert.equal(BigInt(d.balanceOf(ADDR.developer).musdc) - devBefore, (task12Bounty * 7000n) / 10000n);
  assert.equal(BigInt(d.balanceOf(ADDR.creator).musdc) - creatorBefore, (task12Bounty * 3000n) / 10000n);
});

test("demo store: swap, liquidity, staking, voting and delegation", () => {
  setActivePinia(createPinia());
  const d = useDemoStore();
  d.resetDemo();

  // swap mUSDC -> BOUNTY
  const mBefore = BigInt(d.balanceOf(ADDR.developer).musdc);
  const bBefore = BigInt(d.balanceOf(ADDR.developer).bounty);
  const rMusdcBefore = BigInt(d.pool.reserveMusdc);
  const swapIn = BigInt(musdc("100"));
  const result = d.swap(ADDR.developer, "mUSDC", swapIn, 50);
  const record = result.record as { amountOut: string };
  assert.equal(BigInt(d.balanceOf(ADDR.developer).musdc), mBefore - swapIn);
  assert.equal(BigInt(d.balanceOf(ADDR.developer).bounty), bBefore + BigInt(record.amountOut));
  assert.equal(BigInt(d.pool.reserveMusdc), rMusdcBefore + swapIn);

  // add liquidity
  const lpBefore = BigInt(d.balanceOf(ADDR.developer).lp);
  const quote = quoteLiquidity(BigInt(d.pool.reserveMusdc), BigInt(d.pool.reserveBounty), BigInt(musdc("10")), BigInt(bounty("1000")));
  d.addLiquidity(ADDR.developer, quote.amountA, quote.amountB);
  assert.ok(BigInt(d.balanceOf(ADDR.developer).lp) > lpBefore);

  // WETH wrap / unwrap preserves 1:1 value
  const ethBefore = BigInt(d.balanceOf(ADDR.developer).native);
  const wethBefore = BigInt(d.balanceOf(ADDR.developer).weth || "0");
  const wrapAmount = parseUnits("0.01", 18);
  d.wrapEth(ADDR.developer, wrapAmount);
  assert.equal(BigInt(d.balanceOf(ADDR.developer).native), ethBefore - wrapAmount);
  assert.equal(BigInt(d.balanceOf(ADDR.developer).weth || "0"), wethBefore + wrapAmount);
  d.unwrapEth(ADDR.developer, wrapAmount);
  assert.equal(BigInt(d.balanceOf(ADDR.developer).native), ethBefore);
  assert.equal(BigInt(d.balanceOf(ADDR.developer).weth || "0"), wethBefore);

  // staking: stake then claim rewards
  const balBeforeStake = BigInt(d.balanceOf(ADDR.developer).bounty);
  const stakeAmount = BigInt(bounty("100"));
  d.stake(ADDR.developer, stakeAmount);
  assert.equal(BigInt(d.balanceOf(ADDR.developer).bounty), balBeforeStake - stakeAmount);
  const earned = BigInt(d.stakingOf(ADDR.developer).earned);
  assert.ok(earned > 0n);
  d.claimRewards(ADDR.developer);
  assert.equal(d.stakingOf(ADDR.developer).earned, "0");
  assert.ok(BigInt(d.balanceOf(ADDR.developer).bounty) >= balBeforeStake - stakeAmount + earned);

  // governor votes on proposal 101
  const govPower = BigInt(d.votingPowerOf(ADDR.governor));
  assert.ok(govPower > 0n);
  const forBefore = BigInt(d.proposalById("101")!.forVotes);
  d.voteOnProposal("101", ADDR.governor, "for");
  assert.equal(BigInt(d.proposalById("101")!.forVotes), forBefore + govPower);
  assert.throws(() => d.voteOnProposal("101", ADDR.governor, "for"), /已经为该提案投过票/);

  // delegate to another address removes own voting power, delegate back restores
  d.delegateVotes(ADDR.governor, ADDR.developer);
  assert.equal(d.votingPowerOf(ADDR.governor), "0");
  d.delegateVotes(ADDR.governor, ADDR.governor);
  assert.equal(d.votingPowerOf(ADDR.governor), govPower.toString());
});

test("demo personas have distinct roles and valid addresses", () => {
  assert.equal(DEMO_PERSONAS.length, 4);
  for (const p of DEMO_PERSONAS) {
    assert.match(p.address, /^0x[0-9a-fA-F]{40}$/);
    assert.ok(p.name && p.role && p.tagline);
  }
});
