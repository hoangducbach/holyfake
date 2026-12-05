import type { Trade, TradeEnd } from "@holyfake/core";
import type { ChainMarket, Scan } from "./trade-scanner";

export type TradeHubEvent = { type: "trade"; trade: Trade } | { type: "end"; end: TradeEnd };

export interface TradeHub {
  /** Streams the market's new trades. The chain is polled while anyone watches. Returns the unwatch. */
  watch(market: ChainMarket, listener: (event: TradeHubEvent) => void): () => void;
  /** Polls the chain unless the market was polled lately. Waits for it a bounded time; never throws. */
  refresh(market: ChainMarket): Promise<void>;
  /** Ends every watcher's stream and stops polling. */
  close(): void;
}

interface Watched {
  listeners: Set<(event: TradeHubEvent) => void>;
  timer: ReturnType<typeof setInterval>;
}

/**
 * One poller per watched market, shared by its viewers: it starts with the first viewer and stops
 * with the last. Scans of a market never overlap, whether a poller or a GET asked for them, and the
 * trades a scan stores go to the market's viewers once, in chain order.
 */
export function createTradeHub({
  scan,
  pollSeconds,
  refreshSeconds,
  refreshWaitSeconds,
  log,
  nowMs = Date.now,
}: {
  scan: Scan;
  pollSeconds: number;
  refreshSeconds: number;
  refreshWaitSeconds: number;
  log: (msg: string, fields?: Record<string, unknown>) => void;
  nowMs?: () => number;
}): TradeHub {
  const watched = new Map<string, Watched>();
  const inFlight = new Map<string, Promise<void>>();
  const lastScan = new Map<string, number>();

  function emit(id: string, event: TradeHubEvent) {
    for (const listener of watched.get(id)?.listeners ?? []) listener(event);
  }

  function poll(market: ChainMarket): Promise<void> {
    const running = inFlight.get(market.id);
    if (running) return running;
    const done = scan(market)
      .then(({ trades, backfill }) => {
        if (!backfill) for (const trade of trades) emit(market.id, { type: "trade", trade });
      })
      .catch((error) => log("trade scan failed", { market: market.id, error: String(error) }))
      .finally(() => {
        lastScan.set(market.id, nowMs());
        inFlight.delete(market.id);
      });
    inFlight.set(market.id, done);
    return done;
  }

  return {
    watch(market, listener) {
      let entry = watched.get(market.id);
      if (!entry) {
        entry = {
          listeners: new Set(),
          timer: setInterval(() => poll(market), pollSeconds * 1000),
        };
        watched.set(market.id, entry);
        void poll(market);
      }
      const own = entry;
      own.listeners.add(listener);
      return () => {
        if (!own.listeners.delete(listener) || own.listeners.size > 0) return;
        clearInterval(own.timer);
        if (watched.get(market.id) === own) watched.delete(market.id);
      };
    },
    async refresh(market) {
      const at = lastScan.get(market.id);
      if (at !== undefined && nowMs() - at < refreshSeconds * 1000 && !inFlight.has(market.id))
        return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waited = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, refreshWaitSeconds * 1000);
      });
      await Promise.race([poll(market), waited]);
      clearTimeout(timer);
    },
    close() {
      for (const [id, entry] of [...watched]) {
        emit(id, { type: "end", end: { reason: "server_closing" } });
        clearInterval(entry.timer);
      }
      watched.clear();
    },
  };
}
