import { Contract, type Signer, type TransactionReceipt } from "ethers";
import { CONTRACTS, TOKEN_META } from "@/config/network";
import { getBrowserSigner, getContracts, parseTaskCreated } from "@/contracts";
import { nowSec } from "@/utils/format";

export interface ChainTxResult {
  txHash: string;
  blockNumber: number | null;
  chainTaskId?: number | null;
  receipt?: TransactionReceipt | null;
}

function deadline(offsetSec = 1200): bigint {
  return BigInt(nowSec() + offsetSec);
}

async function waitTx(tx: { hash: string; wait: () => Promise<TransactionReceipt | null> }): Promise<{ hash: string; receipt: TransactionReceipt | null }> {
  const receipt = await tx.wait();
  return { hash: tx.hash, receipt };
}

export async function approveErc20(tokenAddress: string, spender: string, amount: bigint, signer?: Signer): Promise<string> {
  const s = signer || (await getBrowserSigner());
  const token = new Contract(tokenAddress, ["function approve(address spender, uint256 value) returns (bool)"], s);
  const tx = await token.approve(spender, amount);
  const { hash } = await waitTx(tx);
  return hash;
}

export async function createTaskOnChain(metadataId: string, amount: bigint, deadlineSec: number, signer?: Signer): Promise<ChainTxResult> {
  const s = signer || (await getBrowserSigner());
  const c = getContracts(s);
  const approveTx = await c.usdc.approve(CONTRACTS.BountyEscrow, amount);
  await approveTx.wait();
  const tx = await c.escrow.createTask(metadataId, amount, deadlineSec);
  const { hash, receipt } = await waitTx(tx);
  const chainTaskId = receipt ? parseTaskCreated(receipt.logs, c.escrow) : null;
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null, chainTaskId };
}

export async function claimTaskOnChain(chainTaskId: number): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.escrow.claimTask(chainTaskId));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function submitWorkOnChain(chainTaskId: number, resultHash: string): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.escrow.submitWork(chainTaskId, resultHash));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function approveWorkOnChain(chainTaskId: number): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.escrow.approveWork(chainTaskId));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function claimAfterReviewOnChain(chainTaskId: number): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.escrow.claimAfterReview(chainTaskId));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function cancelTaskOnChain(chainTaskId: number): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.escrow.cancelTask(chainTaskId));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function refundExpiredOnChain(chainTaskId: number): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.escrow.refundExpired(chainTaskId));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function openDisputeOnChain(chainTaskId: number, evidenceHash: string): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.escrow.openDispute(chainTaskId, evidenceHash));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function swapOnChain(tokenIn: "mUSDC" | "BOUNTY", amountIn: bigint, slippageBps: number): Promise<ChainTxResult & { amountOut: bigint; minOut: bigint }> {
  const signer = await getBrowserSigner();
  const c = getContracts(signer);
  const tokenInAddress = tokenIn === "mUSDC" ? CONTRACTS.MockUSDC : CONTRACTS.BountyToken;
  const tokenOutAddress = tokenIn === "mUSDC" ? CONTRACTS.BountyToken : CONTRACTS.MockUSDC;
  const amountOut: bigint = await c.router.getAmountOut(tokenInAddress, tokenOutAddress, amountIn);
  const minOut = (amountOut * BigInt(10000 - slippageBps)) / 10000n;
  const approveTx = await new Contract(tokenInAddress, ["function approve(address,uint256) returns (bool)"], signer).approve(CONTRACTS.AMMRouter, amountIn);
  await approveTx.wait();
  const { hash, receipt } = await waitTx(await c.router.swapExactTokensForTokens(tokenInAddress, tokenOutAddress, amountIn, minOut, deadline()));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null, amountOut, minOut };
}

export async function wrapEthOnChain(amount: bigint): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.weth.deposit({ value: amount }));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function unwrapEthOnChain(amount: bigint): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.weth.withdraw(amount));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function addLiquidityOnChain(amountMusdc: bigint, amountBounty: bigint, slippageBps = 50): Promise<ChainTxResult> {
  const signer = await getBrowserSigner();
  const c = getContracts(signer);
  const [quotedA, quotedB]: bigint[] = await c.router.quoteLiquidity(CONTRACTS.MockUSDC, CONTRACTS.BountyToken, amountMusdc, amountBounty);
  const minA = (quotedA * BigInt(10000 - slippageBps)) / 10000n;
  const minB = (quotedB * BigInt(10000 - slippageBps)) / 10000n;
  const usdc = new Contract(CONTRACTS.MockUSDC, ["function approve(address,uint256) returns (bool)"], signer);
  const bountyToken = new Contract(CONTRACTS.BountyToken, ["function approve(address,uint256) returns (bool)"], signer);
  await (await usdc.approve(CONTRACTS.AMMRouter, quotedA)).wait();
  await (await bountyToken.approve(CONTRACTS.AMMRouter, quotedB)).wait();
  const { hash, receipt } = await waitTx(await c.router.addLiquidity(CONTRACTS.MockUSDC, CONTRACTS.BountyToken, quotedA, quotedB, minA, minB, deadline()));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function removeLiquidityOnChain(lpShares: bigint, slippageBps = 50): Promise<ChainTxResult> {
  const signer = await getBrowserSigner();
  const c = getContracts(signer);
  await (await c.pair.approve(CONTRACTS.AMMRouter, lpShares)).wait();
  const { hash, receipt } = await waitTx(await c.router.removeLiquidity(CONTRACTS.MockUSDC, CONTRACTS.BountyToken, lpShares, 0n, 0n, deadline()));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function stakeOnChain(amount: bigint): Promise<ChainTxResult> {
  const signer = await getBrowserSigner();
  const c = getContracts(signer);
  await approveErc20(CONTRACTS.BountyToken, CONTRACTS.Staking, amount, signer);
  const { hash, receipt } = await waitTx(await c.staking.stake(amount));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function unstakeOnChain(amount: bigint): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.staking.unstake(amount));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function claimRewardsOnChain(): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.staking.claim());
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function delegateOnChain(delegatee: string): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.bountyToken.delegate(delegatee));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function castVoteOnChain(proposalId: string, support: "for" | "against" | "abstain", reason = ""): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const supportCode = support === "against" ? 0 : support === "for" ? 1 : 2;
  const id = BigInt(proposalId);
  const tx = reason ? await c.governor.castVoteWithReason(id, supportCode, reason) : await c.governor.castVote(id, supportCode);
  const { hash, receipt } = await waitTx(tx);
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export async function proposeDisputeOnChain(taskId: number, workerBps: number, description: string): Promise<ChainTxResult & { proposalId?: string | null }> {
  const c = getContracts(await getBrowserSigner());
  const tx = await c.governor.proposeDisputeResolution(CONTRACTS.BountyEscrow, taskId, workerBps, description);
  const receipt = await tx.wait();
  let proposalId: string | null = null;
  if (receipt) {
    for (const log of receipt.logs) {
      try {
        const parsed = c.governor.interface.parseLog(log);
        if (parsed && (parsed.name === "ProposalCreated" || parsed.name === "ProposalCreatedExtended")) {
          const raw = parsed.args?.proposalId ?? parsed.args?.[0];
          if (raw !== undefined) {
            proposalId = String(raw);
            break;
          }
        }
      } catch {
        /* ignore */
      }
    }
  }
  return { txHash: tx.hash, blockNumber: receipt?.blockNumber ?? null, proposalId };
}

export async function proposeGeneralOnChain(
  targets: string[],
  values: bigint[],
  calldatas: string[],
  description: string
): Promise<ChainTxResult & { proposalId?: string | null }> {
  const c = getContracts(await getBrowserSigner());
  const tx = await c.governor.propose(targets, values, calldatas, description);
  const receipt = await tx.wait();
  let proposalId: string | null = null;
  if (receipt) {
    for (const log of receipt.logs) {
      try {
        const parsed = c.governor.interface.parseLog(log);
        if (parsed && parsed.name === "ProposalCreated") {
          const raw = parsed.args?.proposalId ?? parsed.args?.[0];
          if (raw !== undefined) {
            proposalId = String(raw);
            break;
          }
        }
      } catch {
        /* ignore */
      }
    }
  }
  return { txHash: tx.hash, blockNumber: receipt?.blockNumber ?? null, proposalId };
}

export async function executeProposalOnChain(
  targets: string[],
  values: bigint[],
  calldatas: string[],
  descriptionHash: string
): Promise<ChainTxResult> {
  const c = getContracts(await getBrowserSigner());
  const { hash, receipt } = await waitTx(await c.governor.execute(targets, values, calldatas, descriptionHash));
  return { txHash: hash, blockNumber: receipt?.blockNumber ?? null };
}

export { TOKEN_META };
