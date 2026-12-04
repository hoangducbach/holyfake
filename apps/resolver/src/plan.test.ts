import { describe, expect, it } from "vitest";
import { planMarkets } from "./plan";
import { marketKey } from "./types";

const base = {
  tokenAddress: "T",
  p0: "0.001",
  openTs: 1_800_000_060,
  kLevelsBps: [2500, 5000, 10000],
  durationsSec: [3600, 14400],
  openKeys: new Set<string>(),
  openCount: 0,
  maxOpen: 20,
};

describe("planMarkets", () => {
  it("makes one market per K level and duration, with exact K and close_ts", () => {
    const plan = planMarkets(base);
    expect(plan).toHaveLength(6);
    expect(plan[0]).toEqual({
      kBps: 2500,
      durationSec: 3600,
      openTs: 1_800_000_060,
      closeTs: 1_800_003_660,
      k: "0.00125",
    });
    expect(plan.find((m) => m.kBps === 10000 && m.durationSec === 14400)?.k).toBe("0.002");
  });

  it("skips a (token, K, duration) that already has an open market", () => {
    const plan = planMarkets({ ...base, openKeys: new Set([marketKey("T", 2500, 3600)]) });
    expect(plan).toHaveLength(5);
    expect(plan.some((m) => m.kBps === 2500 && m.durationSec === 3600)).toBe(false);
  });

  it("returns nothing when every combination is already open (a second run opens nothing)", () => {
    const all = new Set(
      base.kLevelsBps.flatMap((k) => base.durationsSec.map((d) => marketKey("T", k, d))),
    );
    expect(planMarkets({ ...base, openKeys: all })).toEqual([]);
  });

  it("never exceeds the cap of open markets", () => {
    expect(planMarkets({ ...base, openCount: 17 })).toHaveLength(3);
    expect(planMarkets({ ...base, openCount: 20 })).toEqual([]);
    expect(planMarkets({ ...base, openCount: 25 })).toEqual([]);
  });

  it("does not count skipped combinations against the cap", () => {
    const openKeys = new Set([marketKey("T", 2500, 3600), marketKey("T", 2500, 14400)]);
    expect(planMarkets({ ...base, openKeys, openCount: 18 })).toHaveLength(2);
  });
});
