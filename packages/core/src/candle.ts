import Decimal from "decimal.js";
import { z } from "zod";

export type Candle = { t: number; o: string; h: string; l: string; c: string; v: string };

const decimalString = z.string().regex(/^\d+(\.\d+)?([eE][+-]?\d+)?$/);

export const candleSchema: z.ZodType<Candle> = z.object({
  t: z.number().int().nonnegative(),
  o: decimalString,
  h: decimalString,
  l: decimalString,
  c: decimalString,
  v: decimalString,
});

export function candleFromRow(row: number[]): Candle {
  const [t, o, h, l, c, v] = row;
  return {
    t: Number(t),
    o: String(o),
    h: String(h),
    l: String(l),
    c: String(c),
    v: String(v),
  };
}

/**
 * Isolated Decimal constructor: 100 significant digits, so sums of price x volume terms (prices
 * down to 1e-12, volumes up to 1e12, tens of candles) stay exact. Only the final division rounds.
 */
export const D = Decimal.clone({ precision: 100, rounding: Decimal.ROUND_HALF_UP });

export const OUTPUT_SIGNIFICANT_DIGITS = 30;

/** Plain-notation decimal string, no trailing zeros, no exponent. Exact for any value that fits. */
export const exact = (d: Decimal): string => d.toFixed();

/** Rounds to 30 significant digits (half up), then serialises with `exact`. Used for every derived price. */
export const rounded = (d: Decimal): string =>
  exact(d.toSignificantDigits(OUTPUT_SIGNIFICANT_DIGITS, Decimal.ROUND_HALF_UP));

/**
 * Keeps candles with from <= t < to, one per timestamp (the first seen wins), sorted ascending.
 */
export function selectCandles(candles: Candle[], from: number, to: number): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const candle of candles) {
    if (candle.t >= from && candle.t < to && !byTime.has(candle.t)) byTime.set(candle.t, candle);
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}
