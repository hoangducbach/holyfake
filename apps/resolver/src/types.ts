import type { Candle } from "@holyfake/core";
import type { TokenSafety } from "@holyfake/db";

/** The facts about one pool that the filters need, parsed once at the CoinGecko boundary. */
export interface PoolFacts {
  address: string;
  baseToken: string;
  quoteToken: string;
  dex: string;
  /** Decimal strings as CoinGecko sends them; null when the field is missing. */
  reserveUsd: string | null;
  volumeH1Usd: string | null;
  createdAtSec: number | null;
}

export interface TokenInfo {
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  safety: TokenSafety;
}

export interface MarketDataSource {
  trendingPools(): Promise<PoolFacts[]>;
  /** Every pool the token trades in, as base or quote. */
  tokenPools(tokenAddress: string): Promise<PoolFacts[]>;
  /** null when CoinGecko does not know the token (404). */
  tokenInfo(tokenAddress: string): Promise<TokenInfo | null>;
  /** Pool address to base-token USD price, as the decimal string CoinGecko sent. */
  poolPrices(poolAddresses: string[]): Promise<Map<string, string>>;
  candles(pool: string, window: { beforeTimestamp: number; limit: number }): Promise<Candle[]>;
}

export interface Logger {
  info(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

export const marketKey = (tokenAddress: string, kBps: number, durationSec: number): string =>
  `${tokenAddress}:${kBps}:${durationSec}`;
