import { describe, expect, it } from "vitest";
import { hashCandles } from "./hash";
import { candle } from "./test-support";

describe("hashCandles", () => {
  it("is the same for the same candles and different when a digit changes", () => {
    const a = [candle(60, "1.5"), candle(120, "1.6")];
    expect(hashCandles(a)).toBe(hashCandles([candle(60, "1.5"), candle(120, "1.6")]));
    expect(hashCandles(a)).not.toBe(hashCandles([candle(60, "1.5"), candle(120, "1.7")]));
    expect(hashCandles(a)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("does not depend on input order or key order", () => {
    const x = candle(60, "1.5");
    const y = candle(120, "1.6");
    expect(hashCandles([y, x])).toBe(hashCandles([x, y]));
    expect(hashCandles([{ v: x.v, c: x.c, l: x.l, h: x.h, o: x.o, t: x.t }])).toBe(
      hashCandles([x]),
    );
  });
});
