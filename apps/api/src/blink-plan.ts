import { type LmsrState, maxCostWithSlippage, type OutcomeIndex, quoteBuy } from "@holyfake/client";

/**
 * Largest amount in [0, hi] whose cost is within `budget`, by binary search. `cost` must grow with
 * the amount; a cost that throws (an amount the quote refuses) counts as over budget. Same search
 * as apps/web/src/lib/trade.ts; the web is not importable from the API.
 */
export function largestWithin(
  budget: bigint,
  cost: (amount: bigint) => bigint,
  hi: bigint,
): bigint {
  const fits = (a: bigint) => {
    try {
      return cost(a) <= budget;
    } catch {
      return false;
    }
  };
  let lo = 0n;
  let top = hi;
  while (lo < top) {
    const mid = (lo + top + 1n) / 2n;
    if (fits(mid)) lo = mid;
    else top = mid - 1n;
  }
  return lo;
}

/** A buy of one outcome sized to a USDC budget. All amounts are micro units. */
export interface BlinkBuyPlan {
  /** Outcome tokens bought. */
  amount: bigint;
  /** LMSR cost into the vault. */
  cost: bigint;
  fee: bigint;
  /** What the wallet pays at the quoted state: cost + fee, at most the budget. */
  total: bigint;
  /** The program's `max_cost`: the quoted total plus the slippage tolerance. */
  maxCost: bigint;
}

/** The most tokens `budget` buys, never above `maxAmount` (the on-chain per-trade limit). Null when it buys none. */
export function planBlinkBuy(
  state: LmsrState,
  outcome: OutcomeIndex,
  budget: bigint,
  maxAmount: bigint,
  slippageBps: number,
): BlinkBuyPlan | null {
  const amount = largestWithin(budget, (a) => quoteBuy(state, outcome, a).total, maxAmount);
  if (amount === 0n) return null;
  const q = quoteBuy(state, outcome, amount);
  return {
    amount,
    cost: q.cost,
    fee: q.fee,
    total: q.total,
    maxCost: maxCostWithSlippage(q.total, slippageBps),
  };
}
