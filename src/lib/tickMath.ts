import Decimal from "decimal.js";

/**
 * price = 1.0001^tick gives the raw price of mintA in terms of mintB at the
 * smallest denomination of each; adjust by the decimals delta to get a
 * human-readable price. Verified against a live SOL-USDC CLMM pool
 * (3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv) on 2026-08-02: decoded
 * sqrtPriceX64 and 1.0001^tickCurrent agree, and both landed within normal
 * market drift of Raydium's own quoted price.
 */
const TICK_BASE = new Decimal("1.0001");

export function tickToPrice(tick: number, decimalsA: number, decimalsB: number): Decimal {
  return TICK_BASE.pow(tick).mul(new Decimal(10).pow(decimalsA - decimalsB));
}

export function priceToTick(price: Decimal | number, decimalsA: number, decimalsB: number): number {
  const adjusted = new Decimal(price).div(new Decimal(10).pow(decimalsA - decimalsB));
  return Math.round(adjusted.ln().div(TICK_BASE.ln()).toNumber());
}

export function sqrtPriceX64ToPrice(sqrtPriceX64: bigint, decimalsA: number, decimalsB: number): Decimal {
  const Q64 = new Decimal(2).pow(64);
  const sqrtPrice = new Decimal(sqrtPriceX64.toString()).div(Q64);
  return sqrtPrice.pow(2).mul(new Decimal(10).pow(decimalsA - decimalsB));
}

export interface DecodedTick {
  tick: number;
  liquidityNet: bigint;
  liquidityGross: bigint;
  // Real on-chain CLMM ticks carry limit-order state beyond the classic
  // Uniswap-v3-style fields above (confirmed against a live pool on
  // 2026-08-02) — surfaced in the raw-tick-data view, not used by the walk.
  orderPhase: bigint;
  ordersAmount: bigint;
  partFilledOrdersRemaining: bigint;
}

export interface LiquidityPoint {
  tick: number;
  price: Decimal;
  liquidity: bigint;
}

/**
 * Walks initialized ticks outward from the pool's current tick, anchored on
 * its real reported `liquidity` (ground truth from the account), rather than
 * summing liquidityNet from zero at the edge of whatever window of tick
 * arrays happened to be fetched.
 *
 * Anchoring at zero breaks the moment the fetch window doesn't reach the
 * true start of the liquidity range: the running sum can go negative or
 * collapse to zero, which silently produces NaN/negative bar heights
 * downstream. Confirmed on a real tight-range stablecoin pool
 * (USDC-USDT, BZtgQEyS6eXUXicYPHecYQ7PybqodXQMvkjUbP4R8mUU) on 2026-08-02 —
 * 182 initialized ticks were fetched but the chart rendered zero visible
 * bars until this was fixed.
 */
export function walkLiquidity(
  ticks: DecodedTick[],
  currentTick: number,
  currentLiquidity: bigint,
  decimalsA: number,
  decimalsB: number
): LiquidityPoint[] {
  const sorted = [...ticks].sort((a, b) => a.tick - b.tick);
  const above = sorted.filter((t) => t.tick > currentTick);
  const belowOrEqual = sorted.filter((t) => t.tick <= currentTick).reverse();

  const points: LiquidityPoint[] = [];

  let liquidity = currentLiquidity;
  for (const t of above) {
    liquidity += t.liquidityNet;
    points.push({ tick: t.tick, price: tickToPrice(t.tick, decimalsA, decimalsB), liquidity });
  }

  liquidity = currentLiquidity;
  for (const t of belowOrEqual) {
    points.push({ tick: t.tick, price: tickToPrice(t.tick, decimalsA, decimalsB), liquidity });
    liquidity -= t.liquidityNet;
  }

  return points.sort((a, b) => a.tick - b.tick);
}
