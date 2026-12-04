// Shapes the API will return. Prices, amounts and token quantities are decimal strings;
// times are unix seconds.

/** The three outcomes a market can settle to. */
export type Outcome = "miss" | "hold" | "fake";

/** What a person can buy: one outcome, or Pumped (equal Real pump and Fake pump). */
export type Pick = Outcome | "touch";

export type KBps = 2500 | 5000 | 10000;
export type DurationSec = 3600 | 14400;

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
  kBps: KBps;
  durationSec: DurationSec;
  openTs: number;
  closeTs: number;
  /** First 1-minute candle close at or above K, or null. */
  touchedAt: number | null;
  lastPrice: string;
  priceUpdatedAt: number;
  prices: OutcomePrices;
  /** Fake ÷ (Real + Fake), 0 to 1. */
  dumpChance: string;
  /** LMSR liquidity, used to quote a buy. */
  liquidityB: string;
}

export interface Proof {
  proofUrl: string;
  proofHash: string;
  openProofHash: string;
  candlesUrl: string;
  programId: string;
  marketAddress: string;
  vaultAddress: string;
  proposeTx: string;
}

export interface Settlement {
  outcome: Outcome;
  settlePrice: string;
  proposedAt: number;
  /** End of the challenge period: the result is final and claims open. */
  claimsOpenTs: number;
  proof: Proof;
}

/** The lifecycle, one variant per state, so a state carries exactly the data it has. */
export type Market =
  | (MarketBase & { state: "open" })
  | (MarketBase & { state: "proposed"; settlement: Settlement })
  | (MarketBase & { state: "finalized"; settlement: Settlement })
  | (MarketBase & { state: "under_review"; reviewSince: number; reason: "gap" | "few_candles" })
  | (MarketBase & { state: "voided"; closingPrices: OutcomePrices; voidedAt: number });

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
}
