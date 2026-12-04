import { AuthenticationError, Coingecko, NotFoundError } from "@coingecko/coingecko-typescript";
import { type Candle, candleFromRow } from "@holyfake/core";
import { parsePool, parseTokenInfo } from "./parse";
import type { MarketDataSource, PoolFacts } from "./types";

const NETWORK = "solana";

export const isAuthError = (error: unknown): boolean => error instanceof AuthenticationError;

export interface CountingSource extends MarketDataSource {
  /** HTTP requests sent so far, retries included. */
  readonly requestCount: number;
}

/**
 * The official SDK behind our MarketDataSource. The SDK retries 408, 409, 429, 5xx and network
 * errors with exponential backoff and jitter (and obeys Retry-After), `maxRetries` times.
 * A 401 is not retried and surfaces as AuthenticationError.
 */
export function createCoinGeckoSource(apiKey: string): CountingSource {
  let requests = 0;
  const countingFetch = (input: string | URL | Request, init?: RequestInit) => {
    requests++;
    return fetch(input, init);
  };
  const client = new Coingecko({ proAPIKey: apiKey, maxRetries: 4, fetch: countingFetch });

  const pools = (items: Parameters<typeof parsePool>[0][]): PoolFacts[] =>
    items.flatMap((item) => parsePool(item) ?? []);

  return {
    get requestCount() {
      return requests;
    },

    async trendingPools() {
      const res = await client.onchain.networks.trendingPools.getNetwork(NETWORK, {
        include: "base_token,quote_token",
        duration: "1h",
      });
      return pools(res.data);
    },

    async tokenPools(tokenAddress) {
      const res = await client.onchain.networks.tokens.pools.get(tokenAddress, {
        network: NETWORK,
      });
      return pools(res.data);
    },

    async tokenInfo(tokenAddress) {
      try {
        const res = await client.onchain.networks.tokens.info.get(tokenAddress, {
          network: NETWORK,
        });
        return parseTokenInfo(res.data);
      } catch (error) {
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },

    async poolPrices(poolAddresses) {
      const res = await client.onchain.networks.pools.multi.getAddresses(poolAddresses.join(","), {
        network: NETWORK,
      });
      const prices = new Map<string, string>();
      for (const item of res.data) {
        const price = item.attributes.base_token_price_usd;
        if (price) prices.set(item.attributes.address, price);
      }
      return prices;
    },

    async candles(pool, { beforeTimestamp, limit }) {
      const res = await client.onchain.networks.pools.ohlcv.getTimeframe("minute", {
        network: NETWORK,
        pool_address: pool,
        aggregate: "1",
        currency: "usd",
        token: "base",
        before_timestamp: beforeTimestamp,
        limit,
      });
      return res.data.attributes.ohlcv_list.map((row): Candle => candleFromRow(row));
    },
  };
}
