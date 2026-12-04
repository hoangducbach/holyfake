import type { OutcomePrices, Pick } from "@/data/types";

export interface BuyQuote {
  /** The most the person pays, fee included. */
  maxCost: number;
  fee: number;
  /** USDC paid out if the pick wins: one per outcome token received. */
  payout: number;
  /** Current price of the pick, 0 to 1. */
  price: number;
}

/** Price of a pick. Pumped is Real pump plus Fake pump. */
export function pickPrice(prices: OutcomePrices, pick: Pick): number {
  if (pick === "touch") return Number(prices.hold) + Number(prices.fake);
  return Number(prices[pick]);
}

/**
 * Preview of a buy for a fixed USDC amount on a three-outcome LMSR.
 * Spending s on outcomes whose combined price is p buys Δ = b·ln((e^(s/b) − 1 + p) / p) of each.
 * This is a display estimate; the program computes the exact amount in fixed point.
 */
export function quoteBuy(input: {
  prices: OutcomePrices;
  b: number;
  feeBps: number;
  pick: Pick;
  amountUsdc: number;
}): BuyQuote {
  const { prices, b, feeBps, pick, amountUsdc } = input;
  const price = pickPrice(prices, pick);
  if (!(amountUsdc > 0)) return { maxCost: 0, fee: 0, payout: 0, price };

  const fee = Math.ceil(amountUsdc * feeBps * 100) / 1_000_000;
  const spend = amountUsdc - fee;
  const shares = b * Math.log((Math.exp(spend / b) - 1 + price) / price);
  const payout = Math.floor(shares * 1_000_000) / 1_000_000;
  return { maxCost: amountUsdc, fee, payout, price };
}
