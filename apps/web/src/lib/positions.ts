import type { MarketStatus } from "@holyfake/client";
import type { Outcome } from "@/data/types";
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

type SummaryRow = { marketId: string; shares: bigint; status: PositionStatus };

/** Totals for the positions page. A running market pays at most its largest holding. */
export function summarize(rows: readonly SummaryRow[]) {
  let claimable = 0n;
  const claimableMarkets = new Set<string>();
  const waitingByMarket = new Map<string, bigint>();
  const lostMarkets = new Set<string>();
  for (const { marketId, shares, status } of rows) {
    const group = positionGroup(status);
    if (status.kind === "claimable") {
      claimable += status.amount;
      claimableMarkets.add(marketId);
    } else if (group === "waiting") {
      const prev = waitingByMarket.get(marketId) ?? 0n;
      waitingByMarket.set(marketId, shares > prev ? shares : prev);
    } else {
      lostMarkets.add(marketId);
    }
  }
  let waiting = 0n;
  for (const v of waitingByMarket.values()) waiting += v;
  return {
    claimable,
    claimableCount: claimableMarkets.size,
    waiting,
    waitingCount: waitingByMarket.size,
    lostCount: lostMarkets.size,
  };
}
