import { type LmsrState, maxCostWithSlippage, quoteBuy } from "@holyfake/client";
import { describe, expect, it } from "vitest";
import { largestWithin, planBlinkBuy } from "./blink-plan";

const state: LmsrState = { q: [0n, 0n, 0n], b: 100_000_000n, feeBps: 100 };

describe("largestWithin", () => {
  it("finds the largest amount whose cost is within the budget", () => {
    expect(largestWithin(1_000n, (a) => 2n * a, 10_000n)).toBe(500n);
  });

  it("is capped at hi", () => {
    expect(largestWithin(1_000n, (a) => a, 40n)).toBe(40n);
  });

  it("returns 0 when nothing fits, and counts a throwing cost as over budget", () => {
    expect(largestWithin(0n, (a) => a, 100n)).toBe(0n);
    const cost = (a: bigint) => {
      if (a > 7n) throw new RangeError("refused");
      return a;
    };
    expect(largestWithin(1_000n, cost, 100n)).toBe(7n);
  });
});

describe("planBlinkBuy", () => {
  it("buys the most tokens the budget pays for, fee included", () => {
    const plan = planBlinkBuy(state, 1, 5_000_000n, 100_000_000n, 100);
    expect(plan).not.toBeNull();
    const p = plan as NonNullable<typeof plan>;
    expect(p.total).toBeLessThanOrEqual(5_000_000n);
    expect(p.total).toBe(quoteBuy(state, 1, p.amount).total);
    expect(quoteBuy(state, 1, p.amount + 1n).total).toBeGreaterThan(5_000_000n);
    expect(p.total).toBe(p.cost + p.fee);
  });

  it("sets max_cost one slippage tolerance above the quoted total", () => {
    const p = planBlinkBuy(state, 2, 10_000_000n, 100_000_000n, 100);
    expect(p?.maxCost).toBe(maxCostWithSlippage(p?.total ?? 0n, 100));
    expect(p?.maxCost).toBeGreaterThan(p?.total ?? 0n);
  });

  it("never buys more than the per-trade limit", () => {
    const p = planBlinkBuy(state, 0, 50_000_000n, 1_000_000n, 100);
    expect(p?.amount).toBe(1_000_000n);
    expect(p?.total).toBeLessThan(50_000_000n);
  });

  it("answers null when the budget buys nothing", () => {
    expect(planBlinkBuy(state, 1, 0n, 100_000_000n, 100)).toBeNull();
    expect(planBlinkBuy(state, 1, 1n, 100_000_000n, 100)).toBeNull();
  });

  it("prices off the current q, so a favourite buys fewer tokens", () => {
    const moved: LmsrState = { ...state, q: [0n, 80_000_000n, 0n] };
    const fresh = planBlinkBuy(state, 1, 5_000_000n, 100_000_000n, 100);
    const dear = planBlinkBuy(moved, 1, 5_000_000n, 100_000_000n, 100);
    expect(dear?.amount).toBeLessThan(fresh?.amount ?? 0n);
  });
});
