import { describe, expect, it } from "vitest";
import { isStale, pickPrice } from "./market";

describe("isStale", () => {
  it("is fresh up to 2 minutes and stale after", () => {
    expect(isStale(1_000, 1_120)).toBe(false);
    expect(isStale(1_000, 1_121)).toBe(true);
  });

  it("is not stale before the first price, so there is no time to show", () => {
    expect(isStale(null, 9_999)).toBe(false);
  });
});

describe("pickPrice", () => {
  it("prices Pumped as Real pump plus Fake pump", () => {
    const prices = { miss: "0.4", hold: "0.25", fake: "0.35" };
    expect(pickPrice(prices, "fake")).toBe(0.35);
    expect(pickPrice(prices, "touch")).toBeCloseTo(0.6, 10);
  });
});
