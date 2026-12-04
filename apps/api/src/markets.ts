export interface MarketRow {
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
}

export interface MarketRepo {
  listOpen(nowSec: number): Promise<MarketRow[]>;
  get(id: string): Promise<MarketRow | null>;
}
