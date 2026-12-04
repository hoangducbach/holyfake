import type { Candle } from "@holyfake/core";
import type { PriceStore } from "./store";
import { chunk, shouldProbeTouch, touchedAtFromCandles } from "./touch";
import type { Logger, MarketDataSource } from "./types";

/** Documented limit of the megafilter's address list; the multi-pool endpoint takes the same. */
export const POOLS_PER_CALL = 50;
const CANDLE_SEC = 60;
const MAX_CANDLES = 1000;
const EXTRA_CANDLES = 5;

export interface PriceDeps {
  source: MarketDataSource;
  store: PriceStore;
  now: () => number;
  log: Logger;
  touchProbeRatio: number;
  isFatal?: (error: unknown) => boolean;
}

export interface PriceSummary {
  closed: number;
  openMarkets: number;
  pools: number;
  priced: number;
  probes: number;
  touched: number;
  errors: number;
}

/**
 * One price pass: close expired markets, one multi-pool call for the rest, store each price with
 * the time it arrived, and for markets near K read candles to set the touch label from a close.
 * A pool missing from the response keeps its old price and old timestamp.
 */
export async function runPrices(deps: PriceDeps): Promise<PriceSummary> {
  const now = deps.now();
  const summary: PriceSummary = {
    closed: await deps.store.closeExpired(now),
    openMarkets: 0,
    pools: 0,
    priced: 0,
    probes: 0,
    touched: 0,
    errors: 0,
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

  const candlesByPool = new Map<string, Candle[]>();
  for (const market of open) {
    const price = prices.get(market.referencePool);
    if (price === undefined) continue;
    if (
      !shouldProbeTouch({
        price,
        k: market.k,
        ratio: deps.touchProbeRatio,
        touchedAt: market.touchedAt,
      })
    ) {
      continue;
    }
    try {
      let candles = candlesByPool.get(market.referencePool);
      if (!candles) {
        summary.probes++;
        candles = await deps.source.candles(market.referencePool, {
          beforeTimestamp: now,
          limit: Math.min(
            MAX_CANDLES,
            Math.ceil((now - market.openTs) / CANDLE_SEC) + EXTRA_CANDLES,
          ),
        });
        candlesByPool.set(market.referencePool, candles);
      }
      const touchedAt = touchedAtFromCandles({
        candles,
        openTs: market.openTs,
        closeTs: market.closeTs,
        k: market.k,
        now,
      });
      if (touchedAt !== null) {
        await deps.store.setTouchedAt(market.id, touchedAt);
        summary.touched++;
      }
    } catch (error) {
      if (deps.isFatal?.(error)) throw error;
      summary.errors++;
      deps.log.error("touch probe failed", {
        marketId: market.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return summary;
}
