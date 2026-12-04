import { describe, expect, it } from "vitest";
import { quoteBuy } from "./quote";

const prices = { miss: "0.4", hold: "0.25", fake: "0.35" };

describe("quoteBuy", () => {
  it("never charges more than the amount entered", () => {
    const q = quoteBuy({ prices, b: 500, feeBps: 100, pick: "fake", amountUsdc: 25 });
    expect(q.maxCost).toBe(25);
    expect(q.fee).toBeCloseTo(0.25, 6);
  });

  it("pays more than the amount spent, and less than at the quoted price, because buying moves the price", () => {
    const q = quoteBuy({ prices, b: 500, feeBps: 0, pick: "fake", amountUsdc: 50 });
    expect(q.payout).toBeGreaterThan(50);
    expect(q.payout).toBeLessThan(50 / 0.35);
  });

  it("matches the LMSR cost function on a fresh market", () => {
    const third = String(1 / 3);
    const q = quoteBuy({
      prices: { miss: third, hold: third, fake: third },
      b: 100,
      feeBps: 0,
      pick: "hold",
      amountUsdc: 10,
    });
    expect(q.payout).toBeCloseTo(27.4226, 3);
  });

  it("prices Pumped as Real pump plus Fake pump", () => {
    const pumped = quoteBuy({ prices, b: 500, feeBps: 0, pick: "touch", amountUsdc: 20 });
    expect(pumped.price).toBeCloseTo(0.6, 9);
    expect(pumped.payout).toBeLessThan(20 / 0.6);
    expect(pumped.payout).toBeGreaterThan(20);
  });

  it("returns nothing to pay for an empty amount", () => {
    const q = quoteBuy({ prices, b: 500, feeBps: 100, pick: "miss", amountUsdc: 0 });
    expect(q.payout).toBe(0);
    expect(q.fee).toBe(0);
  });
});
