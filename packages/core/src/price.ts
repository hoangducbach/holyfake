import { type Candle, D, exact, rounded, selectCandles } from "./candle";

/** Volume-weighted typical price: sum(v * (h + l + c)) / (3 * sum(v)), rounded once at the end. */
export function vwap(candles: Candle[]): string | null {
  let weighted = new D(0);
  let volume = new D(0);
  for (const { h, l, c, v } of candles) {
    const vol = new D(v);
    weighted = weighted.plus(vol.times(new D(h).plus(l).plus(c)));
    volume = volume.plus(vol);
  }
  if (volume.isZero()) return null;
  return rounded(weighted.div(volume.times(3)));
}

export function openPrice(
  candles: Candle[],
  openTs: number,
  rules: { windowMinutes: number; minCandles: number },
): string | null {
  const window = selectCandles(candles, openTs - rules.windowMinutes * 60, openTs);
  if (window.length < rules.minCandles) return null;
  return vwap(window);
}

/** p0 * (1 + kBps / 10000), exact. Computed as p0 * (10000 + kBps) / 10000 so no rounding can occur. */
export function levelFromOpenPrice(p0: string, kBps: number): string {
  return exact(new D(p0).times(10_000 + kBps).div(10_000));
}

export function dumpChance(prices: { hold: string; fake: string }): string | null {
  const fake = new D(prices.fake);
  const sum = new D(prices.hold).plus(fake);
  if (sum.isZero()) return null;
  return rounded(fake.div(sum));
}
