import { describe, expect, it } from "vitest";
import { candleFromRow } from "./candle";
import { firstTouch, settle } from "./settle";
import {
  candle,
  closeTs,
  flatHour,
  lastFiveAt,
  minute,
  mulberry32,
  openTs,
  rules,
  shuffled,
  without,
} from "./test-support";

const run = (candles: ReturnType<typeof flatHour>, k = "150") =>
  settle({ candles, openTs, closeTs, k, rules });

describe("settle outcomes", () => {
  it("MISS when nothing closes at or above K and S is below K", () => {
    expect(run(flatHour("100"))).toEqual({
      status: "resolved",
      outcome: "MISS",
      settlePrice: "100",
      touched: false,
      held: false,
      touchedAt: null,
    });
  });

  it("HOLD when a close touched K and S is at or above K", () => {
    const cs = flatHour("100", { 20: { c: "160" }, ...lastFiveAt("155") });
    expect(run(cs)).toEqual({
      status: "resolved",
      outcome: "HOLD",
      settlePrice: "155",
      touched: true,
      held: true,
      touchedAt: minute(20),
    });
  });

  it("FAKE when a close touched K and S is below K", () => {
    const cs = flatHour("100", { 20: { c: "160" } });
    expect(run(cs)).toEqual({
      status: "resolved",
      outcome: "FAKE",
      settlePrice: "100",
      touched: true,
      held: false,
      touchedAt: minute(20),
    });
  });

  it("is touched through the settle price alone, with touchedAt null", () => {
    const cs = flatHour("100", lastFiveAt("140", { h: "170" }));
    expect(run(cs)).toEqual({
      status: "resolved",
      outcome: "HOLD",
      settlePrice: "150",
      touched: true,
      held: true,
      touchedAt: null,
    });
  });

  it("does not count a wick (high >= K, close < K) as a touch", () => {
    const cs = flatHour("100", { 20: { h: "200", c: "100" } });
    expect(run(cs)).toMatchObject({ outcome: "MISS", touched: false });
    expect(firstTouch(cs, openTs, closeTs, "150")).toBeNull();
  });

  it("counts a close exactly at K as touched, and S exactly at K as held", () => {
    const cs = flatHour("100", { 20: { c: "150" }, ...lastFiveAt("150") });
    expect(run(cs)).toMatchObject({
      outcome: "HOLD",
      settlePrice: "150",
      touched: true,
      held: true,
      touchedAt: minute(20),
    });
  });

  it("reports the first touching candle, not a later one", () => {
    const cs = flatHour("100", { 30: { c: "200" }, 12: { c: "151" } });
    expect(firstTouch(cs, openTs, closeTs, "150")).toBe(minute(12));
  });
});

describe("settle review", () => {
  it("reviews a 15-minute gap and reports it", () => {
    expect(run(without(flatHour("100"), 10, 24))).toEqual({
      status: "review",
      reason: "candle_gap",
      longestGapMinutes: 15,
    });
  });

  it("does not review a 9-minute gap but does at 10", () => {
    expect(run(without(flatHour("100"), 10, 18)).status).toBe("resolved");
    expect(run(without(flatHour("100"), 10, 19))).toMatchObject({
      status: "review",
      reason: "candle_gap",
      longestGapMinutes: 10,
    });
  });

  it("counts a gap at the start of the period", () => {
    expect(run(without(flatHour("100"), 0, 8)).status).toBe("resolved");
    expect(run(without(flatHour("100"), 0, 9))).toMatchObject({
      reason: "candle_gap",
      longestGapMinutes: 10,
    });
  });

  it("counts a gap at the end of the period", () => {
    expect(run(without(flatHour("100"), 50, 59))).toMatchObject({
      reason: "candle_gap",
      longestGapMinutes: 10,
    });
  });

  it("reviews when the last 5 minutes have fewer than 3 candles", () => {
    expect(run(without(flatHour("100"), 57, 59))).toMatchObject({
      status: "review",
      reason: "settle_price_unavailable",
    });
    expect(run(without(flatHour("100"), 58, 59)).status).toBe("resolved");
  });

  it("reviews with settle_price_unavailable for a 9-minute gap at the end", () => {
    expect(run(without(flatHour("100"), 51, 59))).toEqual({
      status: "review",
      reason: "settle_price_unavailable",
      longestGapMinutes: 9,
    });
  });

  it("reviews when the settle window has zero volume", () => {
    const cs = flatHour("100", lastFiveAt("100", { v: "0" }));
    expect(run(cs)).toMatchObject({ status: "review", reason: "settle_price_unavailable" });
  });

  it("reviews an empty candle list", () => {
    expect(run([])).toMatchObject({ status: "review", reason: "candle_gap" });
  });
});

describe("settle exactness and input handling", () => {
  it("is exact for 1e-9 prices with 1e12 volumes, via candleFromRow", () => {
    const row = (n: number, c: number) => candleFromRow([minute(n), c, c, c, c, 1e12]);
    const cs = Array.from({ length: 60 }, (_, n) => row(n, n === 20 ? 2e-9 : 1e-9));
    for (let n = 55; n < 60; n++) cs[n] = row(n, 1.5e-9);
    const r = settle({ candles: cs, openTs, closeTs, k: "0.0000000015", rules });
    expect(r).toEqual({
      status: "resolved",
      outcome: "HOLD",
      settlePrice: "0.0000000015",
      touched: true,
      held: true,
      touchedAt: minute(20),
    });
  });

  it("ignores order and candles outside [openTs, closeTs)", () => {
    const base = flatHour("100", { 20: { c: "160" } });
    const noise = [candle(-1, "9999"), candle(60, "9999"), candle(61, "9999")];
    const expected = run(base);
    expect(run(shuffled([...base, ...noise], mulberry32(7)))).toEqual(expected);
    expect(firstTouch(shuffled([...base, ...noise], mulberry32(8)), openTs, closeTs, "150")).toBe(
      minute(20),
    );
  });

  it("includes openTs and excludes closeTs exactly", () => {
    const base = flatHour("100");
    expect(firstTouch([candle(60, "999"), ...base], openTs, closeTs, "150")).toBeNull();
    expect(firstTouch([candle(-1, "999"), ...base], openTs, closeTs, "150")).toBeNull();
    expect(firstTouch([candle(0, "999")], openTs, closeTs, "150")).toBe(openTs);
    expect(firstTouch([candle(59, "999")], openTs, closeTs, "150")).toBe(minute(59));
  });

  it("keeps the first of duplicate timestamps", () => {
    const base = flatHour("100");
    expect(run([candle(20, "100"), candle(20, "9999"), ...base])).toMatchObject({
      outcome: "MISS",
      touched: false,
    });
    expect(run([candle(20, "9999"), ...base])).toMatchObject({
      touched: true,
      touchedAt: minute(20),
    });
  });
});

describe("settle property", () => {
  it("resolves to exactly one outcome, consistent with touched/held, for random series", () => {
    const rand = mulberry32(12345);
    for (let i = 0; i < 300; i++) {
      const cs = [];
      for (let n = 0; n < 60; n++) {
        if (rand() < 0.15) continue;
        const px = String(80 + Math.floor(rand() * 90));
        cs.push(
          candle(n, px, {
            h: String(Number(px) + Math.floor(rand() * 40)),
            v: String(Math.floor(rand() * 5)),
          }),
        );
      }
      const k = String(100 + Math.floor(rand() * 60));
      const input = { candles: cs, openTs, closeTs, k, rules };
      const r = settle(input);
      expect(settle({ ...input, candles: shuffled(cs, rand) })).toEqual(r);
      if (r.status !== "resolved") continue;
      const flags = [r.outcome === "MISS", r.outcome === "HOLD", r.outcome === "FAKE"];
      expect(flags.filter(Boolean)).toHaveLength(1);
      expect(r.outcome === "MISS").toBe(!r.touched);
      expect(r.outcome === "HOLD").toBe(r.touched && r.held);
      expect(r.outcome === "FAKE").toBe(r.touched && !r.held);
      if (r.held) expect(r.touched).toBe(true);
      expect(r.touchedAt !== null).toBe(cs.some((c) => Number(c.c) >= Number(k)));
    }
  });
});
