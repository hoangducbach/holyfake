import { levelFromOpenPrice } from "@holyfake/core";
import { marketKey } from "./types";

export interface MarketDraft {
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
  k: string;
}

/**
 * The markets to open for one token: every (K, duration) without an open market, cut off so the
 * number of open markets never passes `maxOpen`. Input order decides who is cut.
 */
export function planMarkets(input: {
  tokenAddress: string;
  p0: string;
  openTs: number;
  kLevelsBps: readonly number[];
  durationsSec: readonly number[];
  openKeys: ReadonlySet<string>;
  openCount: number;
  maxOpen: number;
}): MarketDraft[] {
  const room = Math.max(0, input.maxOpen - input.openCount);
  const drafts: MarketDraft[] = [];
  for (const kBps of input.kLevelsBps) {
    for (const durationSec of input.durationsSec) {
      if (drafts.length >= room) return drafts;
      if (input.openKeys.has(marketKey(input.tokenAddress, kBps, durationSec))) continue;
      drafts.push({
        kBps,
        durationSec,
        openTs: input.openTs,
        closeTs: input.openTs + durationSec,
        k: levelFromOpenPrice(input.p0, kBps),
      });
    }
  }
  return drafts;
}
