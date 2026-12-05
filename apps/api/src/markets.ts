import type { Candle } from "@holyfake/core";

export interface MarketRow {
  onchainAddress: string | null;
  id: string;
  tokenAddress: string;
  tokenSymbol: string | null;
  tokenName: string | null;
  tokenImageUrl: string | null;
  referencePool: string;
  p0: string;
  k: string;
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
  state: "open" | "closed" | "proposed" | "under_review" | "finalized" | "voided";
  touchedAt: number | null;
  lastPrice: string | null;
  priceUpdatedAt: number | null;
  outcome: "MISS" | "HOLD" | "FAKE" | null;
  settlePrice: string | null;
  touched: boolean | null;
  held: boolean | null;
  proposedAt: number | null;
  reviewReason: string | null;
  proofSha256: string | null;
}

/** Whether the market still takes trades at `nowSec`. */
export const isOpen = (row: MarketRow, nowSec: number) =>
  row.state === "open" && nowSec < row.closeTs;

export interface StoredProof {
  json: string;
  sha256: string;
}

export interface MarketRepo {
  listOpen(nowSec: number): Promise<MarketRow[]>;
  /** Markets whose close_ts passed in the last 24 hours, newest close first. */
  listEnded(nowSec: number): Promise<MarketRow[]>;
  get(id: string): Promise<MarketRow | null>;
  /** Stored candles of a pool with from <= t < to, ascending. */
  candles(pool: string, from: number, to: number): Promise<Candle[]>;
  proof(marketId: string): Promise<StoredProof | null>;
}
