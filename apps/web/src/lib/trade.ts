import {
  type LmsrState,
  maxCostWithSlippage,
  minReturnWithSlippage,
  type OutcomeIndex,
  quoteBuy,
  quoteBuyPumped,
  quoteSell,
} from "@holyfake/client";
import type { Outcome, Pick } from "@/data/types";

/** Slippage tolerance offered by default: 1%. */
export const DEFAULT_SLIPPAGE_BPS = 100;
export const SLIPPAGE_CHOICES_BPS = [50, 100, 300] as const;

export const outcomeIndex: Record<Outcome, OutcomeIndex> = { miss: 0, hold: 1, fake: 2 };

/** One `user_buy` instruction of a plan, with the limit the program enforces. */
export interface BuyLeg {
  outcome: OutcomeIndex;
  maxCost: bigint;
}

/** A buy ready to sign. All amounts are micro units. */
export interface BuyPlan {
  pick: Pick;
  /** Outcome tokens bought; for Pumped, this many Real pump and this many Fake pump. */
  amount: bigint;
  /** What the wallet pays at the quoted state, fee included. */
  total: bigint;
  fee: bigint;
  /** The most the wallet can pay: the sum of the legs' limits. */
  maxCost: bigint;
  /** USDC paid out if the pick wins. */
  payout: bigint;
  legs: BuyLeg[];
}

export interface SellPlan {
  outcome: Outcome;
  amount: bigint;
  /** What the wallet gets at the quoted state, after the fee. */
  net: bigint;
  fee: bigint;
  /** The least the wallet accepts. */
  minReturn: bigint;
}

/**
 * Largest amount in [0, hi] whose cost is within `budget`, by binary search. `cost` must grow with
 * the amount; a cost that throws (an amount the quote refuses) counts as over budget.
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

function totalFor(state: LmsrState, pick: Pick, amount: bigint): bigint {
  return pick === "touch"
    ? quoteBuyPumped(state, amount).total
    : quoteBuy(state, outcomeIndex[pick], amount).total;
}

/**
 * The most tokens `budget` micro-USDC buys, as a plan with its enforced limits. Null when the
 * budget buys nothing. `maxAmount` is the program's per-trade limit, which applies to each leg.
 */
export function planBuy(
  state: LmsrState,
  maxAmount: bigint,
  pick: Pick,
  budget: bigint,
  slippageBps: number,
): BuyPlan | null {
  const amount = largestWithin(budget, (a) => totalFor(state, pick, a), maxAmount);
  if (amount === 0n) return null;
  if (pick === "touch") {
    const q = quoteBuyPumped(state, amount);
    const hold: BuyLeg = { outcome: 1, maxCost: maxCostWithSlippage(q.hold.total, slippageBps) };
    const fake: BuyLeg = { outcome: 2, maxCost: maxCostWithSlippage(q.fake.total, slippageBps) };
    return {
      pick,
      amount,
      total: q.total,
      fee: q.hold.fee + q.fake.fee,
      maxCost: hold.maxCost + fake.maxCost,
      payout: amount,
      legs: [hold, fake],
    };
  }
  const outcome = outcomeIndex[pick];
  const q = quoteBuy(state, outcome, amount);
  const maxCost = maxCostWithSlippage(q.total, slippageBps);
  return {
    pick,
    amount,
    total: q.total,
    fee: q.fee,
    maxCost,
    payout: amount,
    legs: [{ outcome, maxCost }],
  };
}

/** What the same tokens cost on a market that has moved since `plan` was made. */
export function requote(state: LmsrState, plan: BuyPlan): bigint {
  return totalFor(state, plan.pick, plan.amount);
}

/** Null when the sell would return nothing, which the program refuses. */
export function planSell(
  state: LmsrState,
  outcome: Outcome,
  amount: bigint,
  slippageBps: number,
): SellPlan | null {
  if (amount <= 0n) return null;
  let q: ReturnType<typeof quoteSell>;
  try {
    q = quoteSell(state, outcomeIndex[outcome], amount);
  } catch {
    return null;
  }
  if (q.net <= 0n) return null;
  return {
    outcome,
    amount,
    net: q.net,
    fee: q.fee,
    minReturn: minReturnWithSlippage(q.net, slippageBps),
  };
}
