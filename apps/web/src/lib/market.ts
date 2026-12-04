import type { Market, Outcome, OutcomePrices, Pick } from "@/data/types";
import { formatDuration, formatKLevel } from "./format";

export const outcomeOrder: readonly Outcome[] = ["miss", "hold", "fake"];
export const pickOrder: readonly Pick[] = ["miss", "hold", "fake", "touch"];

export const STALE_AFTER_SEC = 120;

export function isOpen(market: Market): market is Extract<Market, { state: "open" }> {
  return market.state === "open";
}

/** "+50% in 4 h" */
export function targetParts(market: Market): { kLevel: string; duration: string } {
  return { kLevel: formatKLevel(market.kBps), duration: formatDuration(market.durationSec) };
}

/** The outcome a closed market landed on, if it has one. */
export function resultOutcome(market: Market): Outcome | null {
  return market.state === "proposed" || market.state === "finalized"
    ? market.settlement.outcome
    : null;
}

/** A price older than 2 minutes is stale. With no price yet there is nothing to call old. */
export function isStale(priceUpdatedAt: number | null, now: number): boolean {
  return priceUpdatedAt !== null && now - priceUpdatedAt > STALE_AFTER_SEC;
}

/** Price of a pick, 0 to 1. Pumped is Real pump plus Fake pump. */
export function pickPrice(prices: OutcomePrices, pick: Pick): number {
  if (pick === "touch") return Number(prices.hold) + Number(prices.fake);
  return Number(prices[pick]);
}
