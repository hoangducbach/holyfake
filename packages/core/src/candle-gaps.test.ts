import { describe, expect, it } from "vitest";
import { longestGapMinutes } from "./candle-gaps";

const openTs = 1_700_000_040;
const minute = (n: number) => openTs + n * 60;

describe("longestGapMinutes", () => {
  it("is 0 when every minute of the period has a candle", () => {
    const all = Array.from({ length: 30 }, (_, i) => minute(i));
    expect(longestGapMinutes(all, openTs, minute(30))).toBe(0);
  });

  it("counts missing minutes between two candles", () => {
    const candles = [minute(0), minute(1), minute(17), minute(29)];
    expect(longestGapMinutes(candles, openTs, minute(30))).toBe(15);
  });

  it("counts missing minutes at the start and at the end of the period", () => {
    expect(longestGapMinutes([minute(12)], openTs, minute(30))).toBe(17);
    expect(longestGapMinutes([minute(20)], openTs, minute(30))).toBe(20);
  });

  it("is the whole period when there are no candles", () => {
    expect(longestGapMinutes([], openTs, minute(30))).toBe(30);
  });

  it("ignores candles outside the period and input order", () => {
    const candles = [minute(29), minute(-3), minute(0), minute(45)];
    expect(longestGapMinutes(candles, openTs, minute(30))).toBe(28);
  });
});
