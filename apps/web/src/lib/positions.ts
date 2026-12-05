import type { MarketStatus } from "@holyfake/client";
import type { Outcome } from "@/data/types";
import { type Pnl, valueAtPrice } from "./pnl";
import { outcomeIndex } from "./trade";

/** What a position's status needs from the Market account on chain. */
export interface ChainMarket {
  state: MarketStatus;
  closeTs: number;
  /** Prices frozen at close, Q64.64, MISS, HOLD, FAKE. */
  pClose: readonly [bigint, bigint, bigint];
}

/** Where one held outcome stands. Amounts are micro-USDC. */
export type PositionStatus =
  | { kind: "open"; closeTs: number }
  /** Trading is over and there is no result yet. */
  | { kind: "closed" }
  | { kind: "challenge"; claimsOpenTs: number; winning: boolean }
  | { kind: "review" }
  /** `finalize`: the challenge period is over but nobody has finalized; the claim does it first. */
  | { kind: "claimable"; amount: bigint; refund: boolean; finalize: boolean }
  | { kind: "lost" };

export function positionStatus(
  market: ChainMarket,
  outcome: Outcome,
  shares: bigint,
  now: number,
): PositionStatus {
  const index = outcomeIndex[outcome];
  const { state } = market;
  switch (state.kind) {
    case "open":
      return now < market.closeTs ? { kind: "open", closeTs: market.closeTs } : { kind: "closed" };
    case "proposed": {
      const winning = state.outcome === index;
      if (now < state.challengeEndsAt) {
        return { kind: "challenge", claimsOpenTs: state.challengeEndsAt, winning };
      }
      return winning
        ? { kind: "claimable", amount: shares, refund: false, finalize: true }
        : { kind: "lost" };
    }
    case "underReview":
      return { kind: "review" };
    case "finalized":
      return state.outcome === index
        ? { kind: "claimable", amount: shares, refund: false, finalize: false }
        : { kind: "lost" };
    case "voided": {
      // The program pays floor(amount · p_close / 2^64) and refuses a refund of 0.
      const amount = (shares * market.pClose[index]) >> 64n;
      return amount > 0n
        ? { kind: "claimable", amount, refund: true, finalize: false }
        : { kind: "lost" };
    }
  }
}

export type PositionGroup = "claimable" | "waiting" | "lost";

export function positionGroup(status: PositionStatus): PositionGroup {
  if (status.kind === "claimable") return "claimable";
  if (status.kind === "lost") return "lost";
  return "waiting";
}

/**
 * What a held outcome is worth, micro-USDC. A final result is its payout (0 for a loser); until
 * then it is the tokens at the price now. That price is the market's quote for one token, so
 * selling all of them takes a fee and moves the price: the real sale pays a little less. Null
 * when the price cannot be read.
 */
export function positionValue(
  status: PositionStatus,
  outcome: Outcome,
  shares: bigint,
  prices: Record<Outcome, string>,
): bigint | null {
  if (status.kind === "claimable") return status.amount;
  if (status.kind === "lost") return 0n;
  return valueAtPrice(shares, prices[outcome]);
}

type SummaryRow = {
  marketId: string;
  shares: bigint;
  status: PositionStatus;
  value: bigint | null;
  pnl: Pnl | null;
};

/** Totals for the positions page. A running market pays at most its largest holding. */
export function summarize(rows: readonly SummaryRow[]) {
  let claimable = 0n;
  const claimableMarkets = new Set<string>();
  const waitingByMarket = new Map<string, bigint>();
  const lostMarkets = new Set<string>();
  let waitingValue: bigint | null = 0n;
  let pnl = 0n;
  let pnlCount = 0;
  for (const { marketId, shares, status, value, pnl: rowPnl } of rows) {
    const group = positionGroup(status);
    if (status.kind === "claimable") {
      claimable += status.amount;
      claimableMarkets.add(marketId);
    } else if (group === "waiting") {
      const prev = waitingByMarket.get(marketId) ?? 0n;
      waitingByMarket.set(marketId, shares > prev ? shares : prev);
      waitingValue = waitingValue === null || value === null ? null : waitingValue + value;
    } else {
      lostMarkets.add(marketId);
    }
    if (rowPnl) {
      pnl += rowPnl.amount;
      pnlCount += 1;
    }
  }
  let waiting = 0n;
  for (const v of waitingByMarket.values()) waiting += v;
  return {
    claimable,
    claimableCount: claimableMarkets.size,
    waiting,
    waitingCount: waitingByMarket.size,
    /** Null when a price could not be read. */
    waitingValue,
    lostCount: lostMarkets.size,
    /** The PnL of the positions that have one, and how many of them. Not a total of all rows. */
    pnl: { amount: pnl, count: pnlCount },
  };
}
