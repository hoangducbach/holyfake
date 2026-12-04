import { describe, expect, it } from "vitest";
import { planMarkets } from "./plan";
import { marketKey } from "./types";

const PRIORITY = [
  { kBps: 5000, durationSec: 14400 },
  { kBps: 5000, durationSec: 3600 },
  { kBps: 2500, durationSec: 3600 },
  { kBps: 10000, durationSec: 14400 },
  { kBps: 2500, durationSec: 14400 },
  { kBps: 10000, durationSec: 3600 },
];
const tokens = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ tokenAddress: `T${i}`, p0: "0.001" }));

const base = {
  tokens: tokens(1),
  openTs: 1_800_000_060,
  priority: PRIORITY,
  openKeys: new Set<string>(),
  openCount: 0,
  maxOpen: 12,
};

const pairs = (plan: ReturnType<typeof planMarkets>) =>
  plan.map((m) => `${m.tokenAddress}:${m.kBps}:${m.durationSec}`);

describe("planMarkets", () => {
  it("makes markets with exact K and close_ts", () => {
    const plan = planMarkets(base);
    expect(plan[0]).toEqual({
      tokenAddress: "T0",
      kBps: 5000,
      durationSec: 14400,
      openTs: 1_800_000_060,
      closeTs: 1_800_014_460,
      k: "0.0015",
    });
    expect(plan.find((m) => m.kBps === 10000 && m.durationSec === 14400)?.k).toBe("0.002");
  });

  it("spreads the cap across tokens: ten +50%/4 h markets, then two +50%/1 h", () => {
    const plan = planMarkets({ ...base, tokens: tokens(10) });
    expect(plan).toHaveLength(12);
    expect(plan.slice(0, 10).every((m) => m.kBps === 5000 && m.durationSec === 14400)).toBe(true);
    expect(new Set(plan.slice(0, 10).map((m) => m.tokenAddress)).size).toBe(10);
    expect(pairs(plan.slice(10))).toEqual(["T0:5000:3600", "T1:5000:3600"]);
  });

  it("follows the priority list for a single token", () => {
    expect(planMarkets(base).map((m) => [m.kBps, m.durationSec])).toEqual(
      PRIORITY.map((p) => [p.kBps, p.durationSec]),
    );
  });

  it("skips a pair a token already has open without using a slot", () => {
    const openKeys = new Set([marketKey("T0", 5000, 14400)]);
    const plan = planMarkets({ ...base, tokens: tokens(3), openKeys, openCount: 1, maxOpen: 4 });
    expect(pairs(plan)).toEqual(["T1:5000:14400", "T2:5000:14400", "T0:5000:3600"]);
  });

  it("opens nothing new when it runs again over its own result", () => {
    const first = planMarkets({ ...base, tokens: tokens(10) });
    const openKeys = new Set(first.map((m) => marketKey(m.tokenAddress, m.kBps, m.durationSec)));
    expect(planMarkets({ ...base, tokens: tokens(10), openKeys, openCount: first.length })).toEqual(
      [],
    );
  });

  it("never exceeds the cap of open markets", () => {
    expect(planMarkets({ ...base, tokens: tokens(5), openCount: 10 })).toHaveLength(2);
    expect(planMarkets({ ...base, openCount: 12 })).toEqual([]);
    expect(planMarkets({ ...base, openCount: 20 })).toEqual([]);
  });
});
