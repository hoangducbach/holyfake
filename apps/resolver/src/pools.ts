import Decimal from "decimal.js";
import { BONDING_CURVE_DEXES, checkPool, type PoolRules } from "./filters";
import type { PoolFacts } from "./types";

export interface TokenGroup {
  tokenAddress: string;
  pools: PoolFacts[];
}

/** One entry per base token, in the order each token first appears. */
export function groupPoolsByToken(pools: PoolFacts[]): TokenGroup[] {
  const groups = new Map<string, TokenGroup>();
  for (const pool of pools) {
    const group = groups.get(pool.baseToken);
    if (group) group.pools.push(pool);
    else groups.set(pool.baseToken, { tokenAddress: pool.baseToken, pools: [pool] });
  }
  return [...groups.values()];
}

/**
 * The token's own pool (token as base) with the largest reserve, among pools that pass the pool
 * filters (quote, reserve, volume, age) and are not on a bonding curve. A bigger pool that fails a
 * filter would give P0 from thin or stale candles, so it is not eligible.
 */
export function pickReferencePool(
  pools: PoolFacts[],
  tokenAddress: string,
  rules: PoolRules,
  nowSec: number,
): PoolFacts | null {
  let best: { pool: PoolFacts; reserve: Decimal } | null = null;
  for (const pool of pools) {
    if (pool.baseToken !== tokenAddress || BONDING_CURVE_DEXES.has(pool.dex)) continue;
    if (!checkPool(pool, rules, nowSec).pass || pool.reserveUsd === null) continue;
    const reserve = new Decimal(pool.reserveUsd);
    if (!best || reserve.gt(best.reserve)) best = { pool, reserve };
  }
  return best?.pool ?? null;
}
