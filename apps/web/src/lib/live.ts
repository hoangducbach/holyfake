import { type LiveEnd, type LivePrice, liveEventSchemas } from "@holyfake/core";
import type { Candle } from "@/data/types";

/**
 * The pure rules of the live price stream (`GET /markets/:id/live`, contract in
 * docs/measurements/coingecko-websocket-2026-12-05.md). The hook in use-live-price.ts only wires
 * an EventSource to these.
 */

export type LiveEvent =
  | { name: "price"; data: LivePrice }
  | { name: "candle"; data: Candle }
  | { name: "status"; data: { mode: "live" } | { mode: "poll"; reason: string } }
  | { name: "end"; data: LiveEnd };

const finite = (...values: string[]) =>
  values.every((v) => v.trim() !== "" && Number.isFinite(Number(v)));

/** Parses one SSE event at the boundary. Null for anything the contract does not describe. */
export function parseLiveEvent(name: string, raw: string): LiveEvent | null {
  if (!Object.hasOwn(liveEventSchemas, name)) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const key = name as keyof typeof liveEventSchemas;
  const parsed = liveEventSchemas[key].safeParse(json);
  if (!parsed.success) return null;
  const event = { name: key, data: parsed.data } as LiveEvent;
  // The schemas accept any string for a decimal; a price the page cannot draw is dropped here.
  if (event.name === "price" && !finite(event.data.price)) return null;
  if (event.name === "candle" && !finite(event.data.o, event.data.h, event.data.l, event.data.c)) {
    return null;
  }
  return event;
}

export type LiveState = {
  /** The newest price seen on the stream, whatever its source. */
  price: { price: string; t: number } | null;
  mode: "live" | "poll";
  /** A ws-sourced price arrived on this connection. Only then does the page say "Live". */
  wsPrice: boolean;
  /** Candles of the current stream, ascending by `t`. */
  candles: Candle[];
};

export const initialLive: LiveState = { price: null, mode: "poll", wsPrice: false, candles: [] };

/** Keeps the list short: a stream lives at most 30 minutes. */
const MAX_CANDLES = 40;

export function applyLiveEvent(state: LiveState, event: LiveEvent): LiveState {
  switch (event.name) {
    case "price": {
      const { price, t, source } = event.data;
      const newer = state.price === null || t >= state.price.t;
      return {
        ...state,
        price: newer ? { price, t } : state.price,
        wsPrice: state.wsPrice || source === "ws",
      };
    }
    case "candle":
      return { ...state, candles: mergeCandle(state.candles, event.data).slice(-MAX_CANDLES) };
    case "status":
      return event.data.mode === "live"
        ? { ...state, mode: "live" }
        : { ...state, mode: "poll", wsPrice: false };
    case "end":
      return state;
  }
}

export const isLive = (state: LiveState) => state.mode === "live" && state.wsPrice;

/** Puts `candle` in `list` by `t`: replaces the same minute, inserts or appends otherwise. */
export function mergeCandle(list: Candle[], candle: Candle): Candle[] {
  const i = list.findIndex((x) => x.t >= candle.t);
  if (i === -1) return [...list, candle];
  if (list[i]?.t === candle.t) return list.map((x, j) => (j === i ? candle : x));
  return [...list.slice(0, i), candle, ...list.slice(i)];
}

/** The polled candles with the streamed ones laid over them. Same list when nothing streamed. */
export function mergeCandles<T extends Candle[] | null | undefined>(
  base: T,
  streamed: Candle[],
): T {
  if (!base || streamed.length === 0) return base;
  return streamed.reduce(mergeCandle, base) as T;
}

type Priced = { lastPrice: string | null; priceUpdatedAt: number | null };

/** The streamed price when it is newer than the market's own, else the market untouched. */
export function withLivePrice<M extends Priced>(market: M, streamed: LiveState["price"]): M {
  if (!streamed) return market;
  if (market.priceUpdatedAt !== null && streamed.t <= market.priceUpdatedAt) return market;
  return { ...market, lastPrice: streamed.price, priceUpdatedAt: streamed.t };
}

const RECONNECT_BASE_MS = 3000;
const RECONNECT_MAX_MS = 60_000;

/** Wait before the nth reopen (0-based): 3 s, 6 s, 12 s ... capped at 60 s. */
export function reconnectDelayMs(attempt: number): number {
  return Math.min(RECONNECT_BASE_MS * 2 ** Math.min(attempt, 10), RECONNECT_MAX_MS);
}

/** A closed market has nothing more to stream; the other ends are the server's limits. */
export function afterEnd(reason: LiveEnd["reason"]): "stop" | "reopen" {
  return reason === "market_closed" ? "stop" : "reopen";
}
