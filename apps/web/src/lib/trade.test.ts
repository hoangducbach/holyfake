import { quoteBuy, quoteBuyPumped, quoteSell } from "@holyfake/client";
import { describe, expect, it } from "vitest";
import { largestWithin, planBuy, planSell, requote } from "./trade";

const fresh = { q: [0n, 0n, 0n] as const, b: 100_000_000n, feeBps: 100 };
const max = 1_000_000_000_000n;
const TEN = 10_000_000n;

describe("largestWithin", () => {
  it("finds the largest amount whose cost fits the budget", () => {
    const cost = (a: bigint) => a * 3n;
    expect(largestWithin(30n, cost, 1000n)).toBe(10n);
    expect(largestWithin(31n, cost, 1000n)).toBe(10n);
    expect(largestWithin(2n, cost, 1000n)).toBe(0n);
  });

  it("stops at the upper bound", () => {
    expect(largestWithin(10_000n, (a) => a, 50n)).toBe(50n);
  });

  it("treats an amount the quote refuses as too expensive", () => {
    const cost = (a: bigint) => {
      if (a > 40n) throw new RangeError("out of range");
      return a;
    };
    expect(largestWithin(1000n, cost, 100n)).toBe(40n);
  });
});

describe("planBuy", () => {
  it("spends at most the budget, and one more micro-token would cost more than it", () => {
    const plan = planBuy(fresh, max, "fake", TEN, 100);
    if (!plan) throw new Error("expected a plan");
    expect(plan.total).toBeLessThanOrEqual(TEN);
    expect(quoteBuy(fresh, 2, plan.amount + 1n).total).toBeGreaterThan(TEN);
    expect(plan.total).toBe(quoteBuy(fresh, 2, plan.amount).total);
  });

  it("pays 1 USDC per token if right, and more tokens than USDC spent below a price of 1", () => {
    const plan = planBuy(fresh, max, "fake", TEN, 100);
    expect(plan?.payout).toBe(plan?.amount);
    expect(plan?.amount ?? 0n).toBeGreaterThan(TEN);
  });

  it("enforces total plus 1% as the most the wallet pays", () => {
    const plan = planBuy(fresh, max, "hold", TEN, 100);
    if (!plan) throw new Error("expected a plan");
    expect(plan.legs).toEqual([{ outcome: 1, maxCost: (plan.total * 10_100n + 9_999n) / 10_000n }]);
    expect(plan.maxCost).toBe(plan.legs[0]?.maxCost);
  });

  it("with 0 slippage enforces exactly the quote", () => {
    const plan = planBuy(fresh, max, "miss", TEN, 0);
    expect(plan?.maxCost).toBe(plan?.total);
  });

  it("buys equal Real pump and Fake pump for Pumped, each leg with its own limit", () => {
    const plan = planBuy(fresh, max, "touch", TEN, 100);
    if (!plan) throw new Error("expected a plan");
    const q = quoteBuyPumped(fresh, plan.amount);
    expect(plan.total).toBe(q.total);
    expect(plan.total).toBeLessThanOrEqual(TEN);
    expect(quoteBuyPumped(fresh, plan.amount + 1n).total).toBeGreaterThan(TEN);
    expect(plan.legs.map((l) => l.outcome)).toEqual([1, 2]);
    expect(plan.maxCost).toBe(plan.legs.reduce((s, l) => s + l.maxCost, 0n));
  });

  it("caps the amount at the per-trade limit", () => {
    const plan = planBuy(fresh, 5_000_000n, "fake", 1_000_000_000n, 100);
    expect(plan?.amount).toBe(5_000_000n);
    expect(plan?.total).toBeLessThan(1_000_000_000n);
  });

  it("answers null when the budget buys nothing", () => {
    expect(planBuy(fresh, max, "fake", 0n, 100)).toBeNull();
  });
});

describe("requote", () => {
  it("prices the same tokens again on a moved market", () => {
    const plan = planBuy(fresh, max, "fake", TEN, 100);
    if (!plan) throw new Error("expected a plan");
    const moved = { ...fresh, q: quoteBuy(fresh, 2, 50_000_000n).q };
    expect(requote(moved, plan)).toBe(quoteBuy(moved, 2, plan.amount).total);
    expect(requote(moved, plan)).toBeGreaterThan(plan.maxCost);
  });
});

describe("planSell", () => {
  const held = { ...fresh, q: quoteBuy(fresh, 2, 20_000_000n).q };

  it("takes off the slippage tolerance as the least the wallet receives", () => {
    const plan = planSell(held, "fake", 5_000_000n, 100);
    if (!plan) throw new Error("expected a plan");
    expect(plan.net).toBe(quoteSell(held, 2, 5_000_000n).net);
    expect(plan.minReturn).toBe((plan.net * 9_900n) / 10_000n);
  });

  it("refuses a sell that returns nothing", () => {
    expect(planSell(held, "fake", 0n, 100)).toBeNull();
    expect(planSell(held, "fake", 1n, 100)).toBeNull();
  });
});
