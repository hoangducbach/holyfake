import type { Candle, Outcome } from "@holyfake/core";
import type { TokenSafety } from "@holyfake/db";
import type { MarketDraft } from "./plan";

export interface CachedToken {
  address: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  safety: TokenSafety | null;
  safetyFetchedAt: number | null;
}

export interface NewMarkets {
  tokenAddress: string;
  referencePool: string;
  p0: string;
  p0DataHash: string;
  candles: Candle[];
  drafts: MarketDraft[];
  /** Chain writes on: the market's account, already read back from the chain (one draft). */
  onchain?: { address: string; mints: [string, string, string] };
}

export interface InsertedMarket extends MarketDraft {
  id: string;
  tokenAddress: string;
  referencePool: string;
  p0: string;
}

export interface OpenMarket {
  id: string;
  referencePool: string;
}

export interface DiscoverStore {
  /** Open markets right now: how many, and the (token, K, duration) key of each. */
  openMarkets(): Promise<{ count: number; keys: string[] }>;
  getToken(address: string): Promise<CachedToken | null>;
  saveToken(token: CachedToken): Promise<void>;
  /**
   * Inserts the drafts as open markets with their candle evidence. Enforces `maxOpen` and the
   * unique keys itself, so a repeat or concurrent run inserts nothing twice. Returns only the
   * markets this call created.
   */
  insertMarkets(markets: NewMarkets, maxOpen: number): Promise<InsertedMarket[]>;
}

export interface PriceStore {
  /** Moves every open market whose close_ts has passed to `closed`. Returns how many. */
  closeExpired(nowSec: number): Promise<number>;
  listOpen(): Promise<OpenMarket[]>;
  setPrice(poolAddress: string, price: string, nowSec: number): Promise<void>;
}

/** What the candle job needs to know about one pool: its unsettled markets and what is stored. */
export interface PoolNeed {
  pool: string;
  /** Earliest open_ts of the pool's unsettled markets. */
  minOpenTs: number;
  /** Longest duration of the pool's unsettled markets. */
  maxDurationSec: number;
  /** Open time of the newest stored candle, null before the first fetch. */
  lastCandleT: number | null;
}

export interface TouchCandidate {
  id: string;
  k: string;
  openTs: number;
  closeTs: number;
}

export interface CandleStore {
  /** Distinct pools of markets that are open, or closed and not yet settled. */
  listCandlePools(): Promise<PoolNeed[]>;
  /** Upserts the candles and records `fetchedAt` as the pool's last successful fetch, in one step. */
  upsertCandles(pool: string, candles: Candle[], fetchedAt: number): Promise<void>;
  /** Unsettled markets of the pool whose touched_at is not set yet. */
  untouchedMarkets(pool: string): Promise<TouchCandidate[]>;
  /** Stored candles with from <= t < to, ascending. */
  candlesBetween(pool: string, from: number, to: number): Promise<Candle[]>;
  /** Sets touched_at only if it is still null, so it never moves. */
  setTouchedAt(marketId: string, touchedAt: number): Promise<void>;
}

export interface DueMarket {
  id: string;
  tokenAddress: string;
  referencePool: string;
  p0: string;
  k: string;
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
}

export interface Proposal {
  outcome: Outcome;
  settlePrice: string;
  touched: boolean;
  held: boolean;
  /** Fills touched_at when the candle job had not set it yet; never moves an existing value. */
  touchedAt: number | null;
  proposedAt: number;
  proof: { json: string; sha256: string };
}

export interface SettleStore {
  /** Markets that are open or closed with close_ts + delaySec <= nowSec. */
  listDue(nowSec: number, delaySec: number): Promise<DueMarket[]>;
  poolFetchedAt(pool: string): Promise<number | null>;
  candlesBetween(pool: string, from: number, to: number): Promise<Candle[]>;
  /** State proposed plus the proof, atomically. false if the market was already settled. */
  saveProposal(marketId: string, proposal: Proposal): Promise<boolean>;
  /** State under_review with the reason. false if the market was already settled. */
  saveReview(marketId: string, reason: string): Promise<boolean>;
  /** Moves proposed markets whose challenge period is over to finalized. Returns how many. */
  finalizeDue(nowSec: number, challengePeriodSec: number): Promise<number>;
}
