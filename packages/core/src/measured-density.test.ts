import { describe, expect, it } from "vitest";
import { longestGapMinutes } from "./candle-gaps";
import { settle } from "./settle";
import { candle, mulberry32, rules } from "./test-support";

/**
 * docs/measurements/candle-density-2026-12-04.json holds per-pool counts only (no raw candles):
 * candlesFound and longestGapMinutes for a real 240-minute window on 2026-12-04. These rows are
 * copied from it. Each is turned into a candle series with exactly that many candles and exactly
 * that longest gap, with synthetic prices. Real data shows 10 pools, none reaching the 10-minute
 * review gap.
 */
const window = { openTs: 1796364840, closeTs: 1796379240, minutes: 240 };
const measured = [
  ["QI / SOL", 240, 0],
  ["Jesus / SOL", 240, 0],
  ["Pois / SOL", 240, 0],
  ["QEPE / SOL", 240, 0],
  ["WETH / SOL", 219, 2],
  ["ZEC / SOL", 215, 3],
  ["mihao / SOL", 215, 2],
  ["QI / SOL", 240, 0],
  ["TRUMP / USDC", 214, 3],
  ["SPCX / USDC", 209, 4],
] as const;

function seriesWith(found: number, longestGap: number) {
  const missing = new Set<number>();
  if (longestGap > 0) {
    for (let i = 0; i < longestGap; i++) missing.add(10 + i);
    // remaining missing minutes become isolated single gaps, never touching the long gap or each other
    for (let n = 30; missing.size < window.minutes - found; n += 2) missing.add(n);
  }
  const rand = mulberry32(found * 31 + longestGap);
  const out = [];
  for (let n = 0; n < window.minutes; n++) {
    if (missing.has(n)) continue;
    const price = String(1 + Math.floor(rand() * 5) / 100);
    out.push({
      ...candle(0, price, { v: String(100 + Math.floor(rand() * 900)) }),
      t: window.openTs + n * 60,
    });
  }
  return out;
}

describe("settle on series shaped like the measured pools", () => {
  it.each(measured)("%s: %i candles, longest gap %i", (_name, found, gap) => {
    const candles = seriesWith(found, gap);
    expect(candles).toHaveLength(found);
    const times = candles.map((c) => c.t);
    expect(longestGapMinutes(times, window.openTs, window.closeTs)).toBe(gap);
    const r = settle({ candles, openTs: window.openTs, closeTs: window.closeTs, k: "1.25", rules });
    expect(r.status).toBe("resolved");
    expect(r).toMatchObject({ outcome: "MISS", touched: false });
  });

  it("reviews the same measured series once a 10-minute hole is cut into it", () => {
    const candles = seriesWith(209, 4).filter(
      (c) => c.t < window.openTs + 100 * 60 || c.t >= window.openTs + 110 * 60,
    );
    const r = settle({ candles, openTs: window.openTs, closeTs: window.closeTs, k: "1.25", rules });
    expect(r).toMatchObject({ status: "review", reason: "candle_gap" });
  });
});
