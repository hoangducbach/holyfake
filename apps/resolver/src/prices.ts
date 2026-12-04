import type { PriceStore } from "./store";
import type { Logger, MarketDataSource } from "./types";

/** Documented limit of the megafilter's address list; the multi-pool endpoint takes the same. */
export const POOLS_PER_CALL = 50;

export interface PriceDeps {
  source: MarketDataSource;
  store: PriceStore;
  now: () => number;
  log: Logger;
}

export interface PriceSummary {
  closed: number;
  openMarkets: number;
  pools: number;
  priced: number;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * One price pass: close expired markets, one multi-pool call for the rest, and store each price
 * with the time it arrived. A pool missing from the response keeps its old price and old
 * timestamp. The touched label is not set here: the candle job sets it from stored candles.
 */
export async function runPrices(deps: PriceDeps): Promise<PriceSummary> {
  const now = deps.now();
  const summary: PriceSummary = {
    closed: await deps.store.closeExpired(now),
    openMarkets: 0,
    pools: 0,
    priced: 0,
  };
  const open = await deps.store.listOpen();
  summary.openMarkets = open.length;
  const pools = [...new Set(open.map((m) => m.referencePool))];
  summary.pools = pools.length;

  const prices = new Map<string, string>();
  for (const group of chunk(pools, POOLS_PER_CALL)) {
    for (const [pool, price] of await deps.source.poolPrices(group)) prices.set(pool, price);
  }
  for (const [pool, price] of prices) {
    await deps.store.setPrice(pool, price, now);
    summary.priced++;
  }
  return summary;
}
