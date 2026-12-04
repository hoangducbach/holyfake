import { describe, expect, it } from "vitest";
import { candleFromRow, candleSchema } from "./candle";
import { dumpChance, levelFromOpenPrice, openPrice, vwap } from "./price";
import { candle } from "./test-support";

const openTs = 1_700_000_040;
const win = { windowMinutes: 5, minCandles: 3 };
const at = (secondsBefore: number, price: string, v = "1") => ({
  ...candle(0, price, { v }),
  t: openTs - secondsBefore,
});

describe("candleFromRow / candleSchema", () => {
  it("converts numbers with String() once", () => {
    expect(candleFromRow([1_700_000_040, 1e-9, 2e-9, 5e-10, 1.5e-9, 1234.5])).toEqual({
      t: 1_700_000_040,
      o: "1e-9",
      h: "2e-9",
      l: "5e-10",
      c: "1.5e-9",
      v: "1234.5",
    });
  });
  it("accepts a candle and rejects non-decimal strings", () => {
    expect(candleSchema.safeParse(candle(0, "1.5")).success).toBe(true);
    expect(candleSchema.safeParse({ ...candle(0, "1.5"), c: "abc" }).success).toBe(false);
    expect(candleSchema.safeParse({ ...candle(0, "1.5"), t: 1.5 }).success).toBe(false);
  });
});

describe("vwap", () => {
  it("is null with no candles or zero total volume", () => {
    expect(vwap([])).toBeNull();
    expect(vwap([candle(0, "5", { v: "0" })])).toBeNull();
  });
  it("weights (h+l+c)/3 by volume, exactly", () => {
    const a = candle(0, "2", { h: "3", l: "1", v: "1" });
    const b = candle(1, "5", { h: "6", l: "4", v: "3" });
    expect(vwap([a, b])).toBe("4.25");
  });
  it("rounds non-terminating results to 30 significant digits, half up", () => {
    expect(vwap([candle(0, "0", { h: "1", l: "0" })])).toBe("0.333333333333333333333333333333");
    expect(vwap([candle(0, "1", { h: "1", l: "0" })])).toBe("0.666666666666666666666666666667");
  });
  it("stays exact for 1e-12 prices with 1e12 volumes", () => {
    const cs = [
      candle(0, "0.000000000001", { v: "1000000000000" }),
      candle(1, "0.000000000003", { v: "1000000000000" }),
    ];
    expect(vwap(cs)).toBe("0.000000000002");
  });
  it("handles exponent-form strings from String(n)", () => {
    expect(vwap([candle(0, "1e-9", { v: "1e12" })])).toBe("0.000000001");
  });
});

describe("openPrice", () => {
  it("uses candles with openTs - window*60 <= t < openTs only", () => {
    const cs = [at(301, "1000"), at(300, "10"), at(120, "20"), at(60, "30"), at(0, "999")];
    expect(openPrice(cs, openTs, win)).toBe("20");
  });
  it("is null with fewer than minCandles", () => {
    expect(openPrice([at(60, "10"), at(120, "10")], openTs, win)).toBeNull();
  });
  it("is null when total volume is zero", () => {
    const cs = [at(60, "1", "0"), at(120, "1", "0"), at(180, "1", "0")];
    expect(openPrice(cs, openTs, win)).toBeNull();
  });
  it("counts duplicate timestamps once", () => {
    const cs = [at(60, "10"), at(60, "99"), at(120, "10")];
    expect(openPrice(cs, openTs, win)).toBeNull();
  });
});

describe("levelFromOpenPrice", () => {
  it("is p0 * (1 + kBps/10000), exact", () => {
    expect(levelFromOpenPrice("100", 2500)).toBe("125");
    expect(levelFromOpenPrice("1.2345", 5000)).toBe("1.85175");
    expect(levelFromOpenPrice("0.000000001", 10000)).toBe("0.000000002");
  });
});

describe("dumpChance", () => {
  it("is fake / (hold + fake)", () => {
    expect(dumpChance({ hold: "0.2", fake: "0.1" })).toBe("0.333333333333333333333333333333");
    expect(dumpChance({ hold: "0.5", fake: "0" })).toBe("0");
    expect(dumpChance({ hold: "0", fake: "0.5" })).toBe("1");
  });
  it("is null when the sum is 0", () => {
    expect(dumpChance({ hold: "0", fake: "0" })).toBeNull();
  });
});
