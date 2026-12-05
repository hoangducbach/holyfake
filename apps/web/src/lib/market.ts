import type { Market, Outcome, OutcomePrices, Pick } from "@/data/types";
import { formatDuration, formatKLevel } from "./format";

export const outcomeOrder: readonly Outcome[] = ["miss", "hold", "fake"];
export const pickOrder: readonly Pick[] = ["miss", "hold", "fake", "touch"];

export const STALE_AFTER_SEC = 120;

export function isOpen(market: Market): market is Extract<Market, { state: "open" }> {
  return market.state === "open";
}

/**
 * Every market the open and ended lists name, each once. The two lists refresh on their own, so a
 * market that just closed can sit in both until the next refresh; the open copy wins. A repeated
 * market would give two rows the same key, which breaks a collection such as the positions Table.
 */
export function everyMarket(open: readonly Market[], ended: readonly Market[]): Market[] {
  return [...open, ...endedOnly(ended, open)];
}

/** The ended list without the markets the open list still holds. */
export function endedOnly(ended: readonly Market[], open: readonly Market[]): Market[] {
  const openIds = new Set(open.map((m) => m.id));
  return ended.filter((m) => !openIds.has(m.id));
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
