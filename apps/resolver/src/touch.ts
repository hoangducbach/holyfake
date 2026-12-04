import { type Candle, firstTouch } from "@holyfake/core";
import Decimal from "decimal.js";

const CANDLE_SEC = 60;

/** The multi-pool spot price is only a cheap filter: it decides whether to fetch candles. */
export function shouldProbeTouch(input: {
  price: string;
  k: string;
  ratio: number;
  touchedAt: number | null;
}): boolean {
  if (input.touchedAt !== null) return false;
  return new Decimal(input.price).gte(new Decimal(input.k).times(input.ratio));
}

/**
 * Open time of the first finished 1-minute candle whose close is at or above K. The candle still
 * in progress is left out because its close is just the current price and may fall back.
 */
export function touchedAtFromCandles(input: {
  candles: Candle[];
  openTs: number;
  closeTs: number;
  k: string;
  now: number;
}): number | null {
  const finished = input.candles.filter((c) => c.t + CANDLE_SEC <= input.now);
  return firstTouch(finished, input.openTs, input.closeTs, input.k);
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
