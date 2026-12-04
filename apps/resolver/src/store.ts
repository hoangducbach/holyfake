import type { Candle } from "@holyfake/core";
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
  k: string;
  openTs: number;
  closeTs: number;
  touchedAt: number | null;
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
  setOnchainAddress(marketId: string, address: string): Promise<void>;
}

export interface PriceStore {
  /** Moves every open market whose close_ts has passed to `closed`. Returns how many. */
  closeExpired(nowSec: number): Promise<number>;
  listOpen(): Promise<OpenMarket[]>;
  setPrice(poolAddress: string, price: string, nowSec: number): Promise<void>;
  setTouchedAt(marketId: string, touchedAt: number): Promise<void>;
}
