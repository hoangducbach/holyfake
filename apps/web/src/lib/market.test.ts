import { describe, expect, it } from "vitest";
import type { Market } from "@/data/types";
import { everyMarket, isStale, pickPrice } from "./market";

const market = (id: string, state: Market["state"]) => ({ id, state }) as Market;

describe("everyMarket", () => {
  it("names a market once when it just closed and both lists still hold it", () => {
    // The two lists refresh on their own; for up to one refresh a closing market is in both.
    const open = [market("a", "open"), market("b", "open")];
    const ended = [market("b", "closed"), market("c", "finalized")];
    expect(everyMarket(open, ended).map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps the open copy, as the markets page does", () => {
    const merged = everyMarket([market("b", "open")], [market("b", "closed")]);
    expect(merged).toEqual([market("b", "open")]);
  });
});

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
