export function getAmountOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint): bigint {
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n) return 0n;
  const amountInWithFee = amountIn * 997n;
  const numerator = amountInWithFee * reserveOut;
  const denominator = reserveIn * 1000n + amountInWithFee;
  return numerator / denominator;
}

export function minAfterSlippage(amountOut: bigint, slippageBps: number): bigint {
  const bps = BigInt(Math.max(0, Math.min(10000, Math.round(slippageBps))));
  return (amountOut * (10000n - bps)) / 10000n;
}

/** 含手续费价格影响（基点）：1 - 实际报价 × x / (d × y) */
export function priceImpactBps(
  amountIn: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
  amountOut: bigint
): number {
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n || amountOut <= 0n) return 0;
  const actual = (amountOut * reserveIn * 10000n) / (amountIn * reserveOut);
  const impact = 10000n - actual;
  return Math.max(0, Math.min(10000, Number(impact)));
}

/** 给定两种代币预算和储备，返回按池子比例匹配后的实际投入 */
export function quoteLiquidity(
  reserveA: bigint,
  reserveB: bigint,
  maxA: bigint,
  maxB: bigint
): { amountA: bigint; amountB: bigint } {
  if (reserveA <= 0n || reserveB <= 0n) return { amountA: 0n, amountB: 0n };
  const bOptimal = (maxA * reserveB) / reserveA;
  if (bOptimal <= maxB) return { amountA: maxA, amountB: bOptimal };
  const aOptimal = (maxB * reserveA) / reserveB;
  return { amountA: aOptimal, amountB: maxB };
}

export function previewLiquidity(
  reserveA: bigint,
  reserveB: bigint,
  lpSupply: bigint,
  amountA: bigint,
  amountB: bigint
): { minted: bigint; shareBps: number } {
  if (reserveA <= 0n || reserveB <= 0n || lpSupply <= 0n || amountA <= 0n || amountB <= 0n) {
    return { minted: 0n, shareBps: 0 };
  }
  const byA = (amountA * lpSupply) / reserveA;
  const byB = (amountB * lpSupply) / reserveB;
  const minted = byA < byB ? byA : byB;
  const share = (minted * 10000n) / (lpSupply + minted);
  return { minted, shareBps: Number(share) };
}

/** 1 个 base 代币折合多少 quote 代币（人类可读价格） */
export function humanPrice(
  reserveQuote: bigint,
  quoteDecimals: number,
  reserveBase: bigint,
  baseDecimals: number
): number {
  if (reserveBase <= 0n || reserveQuote <= 0n) return 0;
  const q = Number(reserveQuote) / 10 ** quoteDecimals;
  const b = Number(reserveBase) / 10 ** baseDecimals;
  return b > 0 ? q / b : 0;
}
