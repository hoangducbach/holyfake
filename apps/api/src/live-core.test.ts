import { describe, expect, it } from "vitest";
import {
  addViewer,
  backoffDelayMs,
  budgetSpent,
  countMessage,
  createStreamGate,
  decimal,
  msUntilNextUtcDay,
  newBudget,
  type PoolState,
  parseUpstream,
  planPools,
  removeViewer,
  subscriptionChanges,
} from "./live-core";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);

describe("decimal", () => {
  it("writes numbers without exponent notation", () => {
    expect(decimal(1.23e-7)).toBe("0.000000123");
    expect(decimal(0.0012)).toBe("0.0012");
    expect(decimal(12.5)).toBe("12.5");
    expect(decimal(1e21)).toBe("1000000000000000000000");
    expect(decimal(2.5e-10)).toBe("0.00000000025");
  });
});

describe("parseUpstream", () => {
  it("reads an OnchainOHLCV message as a candle with decimal strings", () => {
    const text = JSON.stringify({
      ch: "G3",
      n: "solana",
      pa: "PoolA",
      to: "base",
      i: "1m",
      o: 1.0005,
      h: 1.0006,
      l: 0.9999,
      c: 1.2e-7,
      v: 59672.13,
      t: 1780841100,
    });
    expect(parseUpstream(text)).toEqual({
      kind: "candle",
      pool: "PoolA",
      t: 1780841100,
      o: "1.0005",
      h: "1.0006",
      l: "0.9999",
      c: "0.00000012",
      v: "59672.13",
    });
  });

  it("reads the handshake and subscription replies", () => {
    expect(parseUpstream('{"code":3000,"message":"Connection established","uuid":"x"}')).toEqual({
      kind: "connected",
    });
    expect(parseUpstream('{"type":"welcome","sid":"x"}')).toEqual({ kind: "welcome" });
    expect(
      parseUpstream(
        JSON.stringify({
          type: "confirm_subscription",
          identifier: '{"channel":"OnchainOHLCV"}',
        }),
      ),
    ).toEqual({ kind: "confirmed", channel: "OnchainOHLCV" });
    expect(parseUpstream('{"code":2000,"message":"Subscription successful for x"}')).toEqual({
      kind: "ack",
      code: 2000,
      message: "Subscription successful for x",
    });
  });

  it("does not turn a candle without a close price, or garbage, into a price", () => {
    expect(parseUpstream('{"ch":"G3","pa":"PoolA","t":1,"o":1,"h":1,"l":1,"c":null}').kind).toBe(
      "unknown",
    );
    expect(parseUpstream("not json").kind).toBe("unknown");
  });
});

describe("daily budget", () => {
  const limits = { creditsPerDay: 3, creditsPerMessage: 0.1 };

  it("is spent once the day's messages cost the daily credits", () => {
    let budget = newBudget(T0);
    for (let i = 0; i < 29; i++) budget = countMessage(budget, T0);
    expect(budgetSpent(budget, T0, limits)).toBe(false);
    budget = countMessage(budget, T0);
    expect(budgetSpent(budget, T0, limits)).toBe(true);
  });

  it("starts again at the next UTC day", () => {
    let budget = newBudget(T0);
    for (let i = 0; i < 30; i++) budget = countMessage(budget, T0);
    const tomorrow = T0 + msUntilNextUtcDay(T0);
    expect(budgetSpent(budget, tomorrow, limits)).toBe(false);
    expect(countMessage(budget, tomorrow).messages).toBe(1);
  });

  it("knows how long until midnight UTC", () => {
    expect(msUntilNextUtcDay(T0)).toBe(14 * 3_600_000);
    expect(msUntilNextUtcDay(Date.UTC(2026, 11, 5))).toBe(DAY);
  });
});

describe("backoffDelayMs", () => {
  const opts = { baseMs: 1000, maxMs: 60_000 };

  it("doubles per attempt up to the cap, jittered between half and all of it", () => {
    expect(backoffDelayMs(0, opts, () => 1)).toBe(1000);
    expect(backoffDelayMs(0, opts, () => 0)).toBe(500);
    expect(backoffDelayMs(3, opts, () => 1)).toBe(8000);
    expect(backoffDelayMs(20, opts, () => 1)).toBe(60_000);
    expect(backoffDelayMs(20, opts, () => 0)).toBe(30_000);
  });
});

describe("planPools", () => {
  const opts = { maxPools: 2, graceMs: 30_000, allowed: true };
  const subscribed = (pools: ReadonlyMap<string, PoolState>) =>
    [...pools].filter(([, p]) => p.subscribed).map(([k]) => k);

  it("subscribes a pool for its first viewer and keeps one subscription for later viewers", () => {
    let pools = planPools(addViewer(new Map(), "A", T0), T0, opts);
    expect(subscribed(pools)).toEqual(["A"]);
    const next = planPools(addViewer(pools, "A", T0 + 1), T0 + 1, opts);
    expect(subscriptionChanges(pools, next)).toEqual({ set: [], unset: [] });
    pools = next;
    expect(pools.get("A")?.viewers).toBe(2);
  });

  it("keeps the pool through the grace period after the last viewer, then drops it", () => {
    let pools = planPools(addViewer(new Map(), "A", T0), T0, opts);
    pools = planPools(removeViewer(pools, "A", T0 + 1000), T0 + 1000, opts);
    expect(subscribed(planPools(pools, T0 + 30_999, opts))).toEqual(["A"]);
    const after = planPools(pools, T0 + 31_000, opts);
    expect(subscriptionChanges(pools, after)).toEqual({ set: [], unset: ["A"] });
    expect(after.size).toBe(0);
  });

  it("a viewer who comes back within the grace period keeps the subscription", () => {
    let pools = planPools(addViewer(new Map(), "A", T0), T0, opts);
    pools = planPools(removeViewer(pools, "A", T0), T0, opts);
    pools = planPools(addViewer(pools, "A", T0 + 10_000), T0 + 10_000, opts);
    expect(subscribed(planPools(pools, T0 + 60_000, opts))).toEqual(["A"]);
  });

  it("leaves a pool beyond the cap waiting, and gives it the slot of the oldest idle pool", () => {
    let pools: ReadonlyMap<string, PoolState> = new Map();
    for (const [i, pool] of ["A", "B", "C"].entries()) {
      pools = planPools(addViewer(pools, pool, T0 + i), T0 + i, opts);
    }
    expect(subscribed(pools)).toEqual(["A", "B"]);
    pools = planPools(removeViewer(pools, "B", T0 + 10), T0 + 10, opts);
    expect(subscribed(pools)).toEqual(["A", "C"]);
    expect(pools.has("B")).toBe(false);
  });

  it("evicts the idle pool that went idle first", () => {
    let pools: ReadonlyMap<string, PoolState> = new Map();
    pools = planPools(addViewer(pools, "A", T0), T0, opts);
    pools = planPools(addViewer(pools, "B", T0), T0, opts);
    pools = planPools(removeViewer(pools, "B", T0 + 1), T0 + 1, opts);
    pools = planPools(removeViewer(pools, "A", T0 + 2), T0 + 2, opts);
    pools = planPools(addViewer(pools, "C", T0 + 3), T0 + 3, opts);
    expect(subscribed(pools).sort()).toEqual(["A", "C"]);
  });

  it("subscribes nothing while the upstream is not allowed, and everything wanted once it is", () => {
    let pools = planPools(addViewer(new Map(), "A", T0), T0, { ...opts, allowed: false });
    expect(subscribed(pools)).toEqual([]);
    pools = planPools(pools, T0 + 1, opts);
    expect(subscribed(pools)).toEqual(["A"]);
  });
});

describe("createStreamGate", () => {
  it("allows at most maxPerIp streams per IP and maxTotal in all", () => {
    const gate = createStreamGate({ maxPerIp: 2, maxTotal: 3 });
    expect(gate.tryOpen("1.1.1.1")).toBe(true);
    expect(gate.tryOpen("1.1.1.1")).toBe(true);
    expect(gate.tryOpen("1.1.1.1")).toBe(false);
    expect(gate.tryOpen("2.2.2.2")).toBe(true);
    expect(gate.tryOpen("3.3.3.3")).toBe(false);
    gate.close("1.1.1.1");
    expect(gate.tryOpen("3.3.3.3")).toBe(true);
    expect(gate.open).toBe(3);
  });
});
