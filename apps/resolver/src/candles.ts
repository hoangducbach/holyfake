import { type Candle, firstTouch } from "@holyfake/core";
import type { CandleStore, PoolNeed } from "./store";
import type { Logger, MarketDataSource } from "./types";

/** How often the candle job runs. Move to config.polling when the config package is open. */
export const CANDLE_JOB_EVERY_SEC = 60;

const CANDLE_SEC = 60;
/** The 5 minutes before open_ts that P0 is computed from, shown on the chart too. */
const BEFORE_OPEN_SEC = 5 * 60;
/** CoinGecko returns at most 1000 candles per call. */
const MAX_CANDLES = 1000;

export interface CandleDeps {
  source: MarketDataSource;
  store: CandleStore;
  now: () => number;
  log: Logger;
  isFatal?: (error: unknown) => boolean;
}

export interface CandleSummary {
  pools: number;
  /** CoinGecko calls made this cycle: one per pool. */
  calls: number;
  stored: number;
  touched: number;
  errors: number;
}

/** Drops the minute still in progress: its close is only the current price and may still change. */
export function finishedCandles(candles: Candle[], now: number): Candle[] {
  return candles.filter((c) => c.t + CANDLE_SEC <= now);
}

/**
 * Candles to ask for: from just after the last stored one (or from 5 minutes before the earliest
 * open on the first fetch) up to now, plus the minute in progress. Capped at the longest period
 * plus the P0 window, so a long outage costs history, not an oversized call.
 */
export function candleLimit(now: number, need: PoolNeed): number {
  const from =
    need.lastCandleT === null ? need.minOpenTs - BEFORE_OPEN_SEC : need.lastCandleT + CANDLE_SEC;
  const wanted = Math.max(2, Math.ceil((now - from) / CANDLE_SEC) + 1);
  const cap = Math.min(
    MAX_CANDLES,
    need.maxDurationSec / CANDLE_SEC + BEFORE_OPEN_SEC / CANDLE_SEC + 1,
  );
  return Math.min(wanted, cap);
}

/**
 * One cycle: for each pool with an unsettled market, one call for the candles it is missing, an
 * upsert of the finished ones, then the touch label of its markets from the stored candles.
 */
export async function runCandles(deps: CandleDeps): Promise<CandleSummary> {
  const now = deps.now();
  const pools = await deps.store.listCandlePools();
  const summary: CandleSummary = {
    pools: pools.length,
    calls: 0,
    stored: 0,
    touched: 0,
    errors: 0,
  };
  for (const need of pools) {
    try {
      summary.calls++;
      const fetched = await deps.source.candles(need.pool, {
        beforeTimestamp: now,
        limit: candleLimit(now, need),
      });
      const finished = finishedCandles(fetched, now);
      await deps.store.upsertCandles(need.pool, finished, now);
      summary.stored += finished.length;
      for (const market of await deps.store.untouchedMarkets(need.pool)) {
        const stored = await deps.store.candlesBetween(need.pool, market.openTs, market.closeTs);
        const touchedAt = firstTouch(stored, market.openTs, market.closeTs, market.k);
        if (touchedAt === null) continue;
        await deps.store.setTouchedAt(market.id, touchedAt);
        summary.touched++;
      }
    } catch (error) {
      if (deps.isFatal?.(error)) throw error;
      summary.errors++;
      deps.log.error("candle fetch failed", {
        pool: need.pool,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return summary;
}
