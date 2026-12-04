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
}

/**
 * What anyone can check about a result. Only the proof file and its hash come from the API; the
 * chain fields exist on mock data until the program is live.
 */
export interface Proof {
  proofUrl: string | null;
  proofHash: string | null;
  openProofHash?: string;
  candlesUrl?: string;
  programId?: string;
  marketAddress?: string;
  vaultAddress?: string;
  proposeTx?: string;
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

export interface Position {
  marketId: string;
  outcome: Outcome;
  /** Outcome tokens held; each pays 1 USDC if it wins. */
  shares: string;
  /** USDC paid in total. */
  cost: string;
  /** Average price paid per token, 0 to 1. */
  avgPrice: string;
}

export interface ProtocolConfig {
  feeBps: number;
  maxTradeUsdc: number;
  /** LMSR liquidity, used to preview a buy. */
  liquidityB: string;
}
