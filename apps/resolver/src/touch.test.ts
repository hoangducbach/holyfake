import { describe, expect, it } from "vitest";
import { candle } from "./test-support";
import { chunk, shouldProbeTouch, touchedAtFromCandles } from "./touch";

describe("shouldProbeTouch", () => {
  const k = "1.25";
  it("probes at or above 97% of K when not yet touched", () => {
    expect(shouldProbeTouch({ price: "1.2125", k, ratio: 0.97, touchedAt: null })).toBe(true);
    expect(shouldProbeTouch({ price: "1.4", k, ratio: 0.97, touchedAt: null })).toBe(true);
  });
  it("does not probe under the ratio", () => {
    expect(shouldProbeTouch({ price: "1.21249", k, ratio: 0.97, touchedAt: null })).toBe(false);
  });
  it("does not probe a market that is already touched", () => {
    expect(shouldProbeTouch({ price: "2", k, ratio: 0.97, touchedAt: 1_800_000_000 })).toBe(false);
  });
});

describe("touchedAtFromCandles", () => {
  const openTs = 1_800_000_000;
  const closeTs = openTs + 3600;
  const now = openTs + 1800;
  const k = "1.25";

  it("returns the time of the first candle whose close is at or above K", () => {
    const candles = [
      candle(openTs, "1.0"),
      candle(openTs + 60, "1.25"),
      candle(openTs + 120, "1.4"),
    ];
    expect(touchedAtFromCandles({ candles, openTs, closeTs, k, now })).toBe(openTs + 60);
  });

  it("ignores a wick: high at or above K with a close below K is not a touch", () => {
    const candles = [candle(openTs + 60, "1.1", { h: "1.9" })];
    expect(touchedAtFromCandles({ candles, openTs, closeTs, k, now })).toBeNull();
  });

  it("ignores the candle still in progress", () => {
    const candles = [candle(now - 30, "1.5")];
    expect(touchedAtFromCandles({ candles, openTs, closeTs, k, now })).toBeNull();
  });

  it("ignores candles before open_ts", () => {
    const candles = [candle(openTs - 60, "2")];
    expect(touchedAtFromCandles({ candles, openTs, closeTs, k, now })).toBeNull();
  });
});

describe("chunk", () => {
  it("splits into groups of at most the size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});
