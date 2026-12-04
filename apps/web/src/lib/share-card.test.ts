import { describe, expect, it } from "vitest";
import { parseShareCard, shareCardQuery } from "./share-card";

const card = { symbol: "QI", kBps: 5000, durationSec: 3600, odds: 0.31, won: 12_500_000n };

describe("share card query", () => {
  it("round-trips through the URL", () => {
    expect(parseShareCard(new URLSearchParams(shareCardQuery(card)))).toEqual(card);
  });

  it("refuses anything that is not a short symbol and plain numbers", () => {
    const bad = (patch: Record<string, string>) => {
      const params = new URLSearchParams(shareCardQuery(card));
      for (const [k, v] of Object.entries(patch)) params.set(k, v);
      return parseShareCard(params);
    };
    expect(bad({ s: "<script>" })).toBeNull();
    expect(bad({ s: "A".repeat(30) })).toBeNull();
    expect(bad({ o: "2" })).toBeNull();
    expect(bad({ w: "-1" })).toBeNull();
    expect(bad({ k: "abc" })).toBeNull();
    expect(parseShareCard(new URLSearchParams())).toBeNull();
  });
});
