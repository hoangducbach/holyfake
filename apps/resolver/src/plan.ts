import { levelFromOpenPrice } from "@holyfake/core";
import { marketKey } from "./types";

export interface MarketDraft {
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
  k: string;
}

export interface PlannedMarket extends MarketDraft {
  tokenAddress: string;
}

export interface MarketPair {
  kBps: number;
  durationSec: number;
}

/**
 * The markets to open, breadth-first: for each (K, duration) pair in priority order, one market
 * per token in trending order, until the number of open markets reaches `maxOpen`. A token that
 * already has the pair open is skipped without using a slot. Result is in allocation order.
 */
export function planMarkets(input: {
  tokens: readonly { tokenAddress: string; p0: string }[];
  openTs: number;
  priority: readonly MarketPair[];
  openKeys: ReadonlySet<string>;
  openCount: number;
  maxOpen: number;
}): PlannedMarket[] {
  const room = Math.max(0, input.maxOpen - input.openCount);
  const plan: PlannedMarket[] = [];
  for (const { kBps, durationSec } of input.priority) {
    for (const { tokenAddress, p0 } of input.tokens) {
      if (plan.length >= room) return plan;
      if (input.openKeys.has(marketKey(tokenAddress, kBps, durationSec))) continue;
      plan.push({
        tokenAddress,
        kBps,
        durationSec,
        openTs: input.openTs,
        closeTs: input.openTs + durationSec,
        k: levelFromOpenPrice(p0, kBps),
      });
    }
  }
  return plan;
}
