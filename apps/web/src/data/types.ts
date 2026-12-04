// Shapes the API will return. Prices, amounts and token quantities are decimal strings;
// times are unix seconds.

/** The three outcomes a market can settle to. */
export type Outcome = "miss" | "hold" | "fake";

/** What a person can buy: one outcome, or Pumped (equal Real pump and Fake pump). */
export type Pick = Outcome | "touch";

export type OutcomePrices = Record<Outcome, string>;

export interface Token {
  symbol: string;
  name: string;
  address: string;
  imageUrl: string | null;
}

interface MarketBase {
  id: string;
  token: Token;
  poolAddress: string;
  p0: string;
  k: string;
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
  /** First 1-minute candle close at or above K, or null. */
  touchedAt: number | null;
  /** Null before the first price arrives. */
  lastPrice: string | null;
  /** When `lastPrice` arrived. A price older than 2 minutes is stale. */
  priceUpdatedAt: number | null;
  prices: OutcomePrices;
  /** Fake price ÷ Pumped price (Real + Fake), 0 to 1. Null when both are zero. */
  dumpChance: string | null;
  /** Where the market trades on chain. Null when it has no on-chain account (yet). */
  chain: MarketChain | null;
}

/** The on-chain addresses of a market, as the API reports them. */
export interface MarketChain {
  address: string;
  programId: string;
  usdcMint: string;
  mints: Record<Outcome, string>;
}

/** What anyone can check about a result. */
export interface Proof {
  proofUrl: string | null;
  proofHash: string | null;
  programId?: string;
  marketAddress?: string;
}

export interface Settlement {
  outcome: Outcome;
  settlePrice: string;
  proposedAt: number;
  /** End of the challenge period: the result is final and claims open. */
  claimsOpenTs: number;
  proof: Proof | null;
}

export type ReviewReason = "gap" | "few_candles" | "other";

/** The lifecycle, one variant per state, so a state carries exactly the data it has. */
export type Market =
  | (MarketBase & { state: "open" })
  /** Past the deadline, no result yet. */
  | (MarketBase & { state: "closed" })
  | (MarketBase & { state: "proposed"; settlement: Settlement })
  | (MarketBase & { state: "finalized"; settlement: Settlement })
  | (MarketBase & { state: "under_review"; reason: ReviewReason })
  | (MarketBase & { state: "voided"; closingPrices: OutcomePrices });

export type MarketState = Market["state"];

export interface Candle {
  t: number;
  o: string;
  h: string;
  l: string;
  c: string;
  v: string;
}
