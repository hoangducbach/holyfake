import { describe, expect, it } from "vitest";
import {
  B_MAX,
  B_MIN,
  fee,
  formatPrice,
  type LmsrState,
  lmsrPrices,
  maxCostWithSlippage,
  minReturnWithSlippage,
  Q64_ONE,
  quoteBuy,
  quoteBuyPumped,
  quoteSell,
  subsidy,
} from "./lmsr";
import { ONCHAIN_VECTORS } from "./lmsr.vectors";

const B = 100_000_000n; // 100 USDC, the configured liquidity

/** Exact LMSR cost in micro-USDC with doubles: b · ln Σ exp(qᵢ / b). */
function costRef(q: readonly bigint[], b: bigint): number {
  const bf = Number(b);
  const qs = q.map(Number);
  const m = Math.max(...qs);
  return m + bf * Math.log(qs.reduce((s, x) => s + Math.exp((x - m) / bf), 0));
}

function state(q: [bigint, bigint, bigint], b = B, feeBps = 100): LmsrState {
  return { q, b, feeBps };
}

describe("subsidy", () => {
  it("is b·ln 3 rounded up to a whole micro-USDC", () => {
    expect(subsidy(100_000_000n)).toBe(109_861_229n);
    expect(subsidy(B_MIN)).toBe(1_098_613n);
  });
});

describe("prices", () => {
  it("are one third each on a fresh market", () => {
    const p = lmsrPrices([0n, 0n, 0n], B);
    expect(p[0]).toBe(p[1]);
    expect(p[1]).toBe(p[2]);
    expect(formatPrice(p[0])).toBe("0.333333");
  });

  it("sum to at most 1 and at least 1 - 1e-6", () => {
    for (const q of [
      [0n, 0n, 0n],
      [50_000_000n, 0n, -20_000_000n],
      [3_000_000_000n, 2_800_000_000n, 2_500_000_000n],
      [1n << 50n, 0n, 0n],
    ] as [bigint, bigint, bigint][]) {
      const sum = lmsrPrices(q, B).reduce((s, p) => s + p, 0n);
      expect(sum <= Q64_ONE).toBe(true);
      expect(Q64_ONE - sum < Q64_ONE / 1_000_000n).toBe(true);
    }
  });

  it("move toward the outcome that was bought", () => {
    const before = lmsrPrices([0n, 0n, 0n], B);
    const after = lmsrPrices(quoteBuy(state([0n, 0n, 0n]), 1, 10_000_000n).q, B);
    expect(after[1] > before[1]).toBe(true);
    expect(after[0] < before[0]).toBe(true);
  });
});

describe("quoteBuy and quoteSell", () => {
  const cases: { q: [bigint, bigint, bigint]; outcome: 0 | 1 | 2; amount: bigint }[] = [
    { q: [0n, 0n, 0n], outcome: 0, amount: 1n },
    { q: [0n, 0n, 0n], outcome: 1, amount: 10_000_000n },
    { q: [0n, 0n, 0n], outcome: 2, amount: 500_000_000n },
    { q: [30_000_000n, -5_000_000n, 12_000_000n], outcome: 1, amount: 7_654_321n },
    { q: [3_000_000_000n, 2_800_000_000n, 2_500_000_000n], outcome: 2, amount: 100_000_000n },
  ];

  it("a buy never pays less than the exact cost and rounds up by less than 1 micro-USDC", () => {
    for (const { q, outcome, amount } of cases) {
      const next = [...q] as [bigint, bigint, bigint];
      next[outcome] += amount;
      const exact = costRef(next, B) - costRef(q, B);
      const quote = quoteBuy(state(q), outcome, amount);
      expect(Number(quote.cost)).toBeGreaterThanOrEqual(exact - 1e-3);
      expect(Number(quote.cost)).toBeLessThan(exact + 1 + 1e-3);
      expect(quote.q).toEqual(next);
    }
  });

  it("a sell never returns more than the exact value", () => {
    for (const { q, outcome, amount } of cases) {
      const next = [...q] as [bigint, bigint, bigint];
      next[outcome] -= amount;
      const exact = costRef(q, B) - costRef(next, B);
      const quote = quoteSell(state(q), outcome, amount);
      expect(Number(quote.gross)).toBeLessThanOrEqual(exact + 1e-3);
      expect(Number(quote.gross)).toBeGreaterThan(exact - 1 - 1e-3);
      expect(quote.q).toEqual(next);
    }
  });

  it("adds the fee to a buy and takes it off a sell, rounded up", () => {
    const buy = quoteBuy(state([0n, 0n, 0n], B, 100), 1, 10_000_000n);
    expect(buy.fee).toBe((buy.cost * 100n + 9_999n) / 10_000n);
    expect(buy.total).toBe(buy.cost + buy.fee);
    const sell = quoteSell(state(buy.q, B, 100), 1, 10_000_000n);
    expect(sell.net).toBe(sell.gross - fee(sell.gross, 100));
    expect(sell.net < buy.total).toBe(true);
  });

  it("matches the program to the micro-USDC on every vector measured on the local network", () => {
    expect(ONCHAIN_VECTORS.length).toBeGreaterThan(0);
    for (const v of ONCHAIN_VECTORS) {
      const s = state(v.q, v.b, v.feeBps);
      if (v.kind === "buy") {
        const quote = quoteBuy(s, v.outcome, v.amount);
        expect({ cost: quote.cost, fee: quote.fee }).toEqual({ cost: v.usdc, fee: v.fee });
      } else {
        const quote = quoteSell(s, v.outcome, v.amount);
        expect({ net: quote.net, fee: quote.fee }).toEqual({ net: v.usdc, fee: v.fee });
      }
    }
  });

  it("refuses amounts and liquidity outside the program's bounds", () => {
    expect(() => quoteBuy(state([0n, 0n, 0n], B_MIN - 1n), 0, 1n)).toThrow(RangeError);
    expect(() => quoteBuy(state([0n, 0n, 0n], B_MAX + 1n), 0, 1n)).toThrow(RangeError);
    expect(() => quoteBuy(state([1n << 60n, 0n, 0n]), 0, 1n)).toThrow(RangeError);
    expect(() => quoteBuy(state([0n, 0n, 0n]), 0, 0n)).toThrow(RangeError);
  });
});

describe("buy Pumped", () => {
  it("is a HOLD buy then a FAKE buy from the state the first one leaves", () => {
    const s = state([5_000_000n, 0n, 0n]);
    const pumped = quoteBuyPumped(s, 3_000_000n);
    const hold = quoteBuy(s, 1, 3_000_000n);
    const fake = quoteBuy({ ...s, q: hold.q }, 2, 3_000_000n);
    expect(pumped.hold).toEqual(hold);
    expect(pumped.fake).toEqual(fake);
    expect(pumped.total).toBe(hold.total + fake.total);
    expect(pumped.q).toEqual([5_000_000n, 3_000_000n, 3_000_000n]);
  });
});

describe("slippage", () => {
  it("raises max_cost and lowers min_return by the tolerance, never past the quote", () => {
    expect(maxCostWithSlippage(1_000_000n, 50)).toBe(1_005_000n);
    expect(maxCostWithSlippage(1_000_001n, 50)).toBe(1_005_002n);
    expect(minReturnWithSlippage(1_000_000n, 50)).toBe(995_000n);
    expect(minReturnWithSlippage(1_000_001n, 50)).toBe(995_000n);
    expect(maxCostWithSlippage(7n, 0)).toBe(7n);
    expect(minReturnWithSlippage(7n, 0)).toBe(7n);
  });
});
