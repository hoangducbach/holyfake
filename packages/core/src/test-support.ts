import type { Candle } from "./candle";

export const openTs = 1_700_000_040;
export const closeTs = openTs + 3600;
export const minute = (n: number) => openTs + n * 60;
export const rules = {
  reviewGapMinutes: 10,
  settlePriceWindowMinutes: 5,
  settlePriceMinCandles: 3,
};

export function candle(n: number, close: string, extra: Partial<Candle> = {}): Candle {
  return { t: minute(n), o: close, h: close, l: close, c: close, v: "1", ...extra };
}

/** One candle per minute of the hour, each priced at `price`; `override` replaces chosen minutes. */
export function flatHour(price: string, override: Record<number, Partial<Candle>> = {}): Candle[] {
  return Array.from({ length: 60 }, (_, n) => candle(n, price, override[n]));
}

export function without(candles: Candle[], from: number, toInclusive: number): Candle[] {
  return candles.filter((c) => c.t < minute(from) || c.t > minute(toInclusive));
}

export function lastFiveAt(
  price: string,
  extra: Partial<Candle> = {},
): Record<number, Partial<Candle>> {
  const o: Record<number, Partial<Candle>> = {};
  for (let n = 55; n < 60; n++) o[n] = { o: price, h: price, l: price, c: price, ...extra };
  return o;
}

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}
