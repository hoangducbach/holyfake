import type { Candle } from "@holyfake/core";
import type { ChainGateway, ChainMarketInput } from "./chain";
import type {
  CachedToken,
  DiscoverStore,
  InsertedMarket,
  NewMarkets,
  OpenMarket,
  PriceStore,
} from "./store";
import { type MarketDataSource, marketKey, type PoolFacts, type TokenInfo } from "./types";

/** In-memory stand-ins for tests. The real store gets its guarantees from Postgres constraints. */
export class FakeSource implements MarketDataSource {
  calls = {
    trending: 0,
    tokenPools: [] as string[],
    tokenInfo: [] as string[],
    prices: [] as string[][],
    candles: [] as string[],
  };
  trending: PoolFacts[] = [];
  poolsByToken = new Map<string, PoolFacts[]>();
  infoByToken = new Map<string, TokenInfo | null>();
  candlesByPool = new Map<string, Candle[]>();
  priceByPool = new Map<string, string>();

  async trendingPools() {
    this.calls.trending++;
    return this.trending;
  }
  async tokenPools(token: string) {
    this.calls.tokenPools.push(token);
    return this.poolsByToken.get(token) ?? [];
  }
  async tokenInfo(token: string) {
    this.calls.tokenInfo.push(token);
    return this.infoByToken.get(token) ?? null;
  }
  async poolPrices(addresses: string[]) {
    this.calls.prices.push(addresses);
    const out = new Map<string, string>();
    for (const a of addresses) {
      const price = this.priceByPool.get(a);
      if (price !== undefined) out.set(a, price);
    }
    return out;
  }
  async candles(pool: string) {
    this.calls.candles.push(pool);
    return this.candlesByPool.get(pool) ?? [];
  }
}

export type FakeMarket = InsertedMarket & {
  state: "open" | "closed";
  touchedAt: number | null;
  lastPrice: string | null;
  priceUpdatedAt: number | null;
  onchainAddress: string | null;
};

export class FakeStore implements DiscoverStore, PriceStore {
  tokens = new Map<string, CachedToken>();
  markets: FakeMarket[] = [];
  private nextId = 1;

  async openMarkets() {
    const open = this.markets.filter((m) => m.state === "open");
    return {
      count: open.length,
      keys: open.map((m) => marketKey(m.tokenAddress, m.kBps, m.durationSec)),
    };
  }
  async getToken(address: string) {
    return this.tokens.get(address) ?? null;
  }
  async saveToken(token: CachedToken) {
    this.tokens.set(token.address, token);
  }
  async insertMarkets(input: NewMarkets, maxOpen: number) {
    const inserted: InsertedMarket[] = [];
    for (const draft of input.drafts) {
      const open = this.markets.filter((m) => m.state === "open");
      const duplicate = open.some(
        (m) =>
          m.tokenAddress === input.tokenAddress &&
          m.kBps === draft.kBps &&
          m.durationSec === draft.durationSec,
      );
      if (duplicate || open.length >= maxOpen) continue;
      const row: InsertedMarket = {
        ...draft,
        id: `m${this.nextId++}`,
        tokenAddress: input.tokenAddress,
        referencePool: input.referencePool,
        p0: input.p0,
      };
      this.markets.push({
        ...row,
        state: "open",
        touchedAt: null,
        lastPrice: null,
        priceUpdatedAt: null,
        onchainAddress: null,
      });
      inserted.push(row);
    }
    return inserted;
  }
  async setOnchainAddress(marketId: string, address: string) {
    const m = this.markets.find((x) => x.id === marketId);
    if (m) m.onchainAddress = address;
  }

  async closeExpired(nowSec: number) {
    let n = 0;
    for (const m of this.markets) {
      if (m.state === "open" && m.closeTs <= nowSec) {
        m.state = "closed";
        n++;
      }
    }
    return n;
  }
  async listOpen(): Promise<OpenMarket[]> {
    return this.markets
      .filter((m) => m.state === "open")
      .map((m) => ({
        id: m.id,
        referencePool: m.referencePool,
        k: m.k,
        openTs: m.openTs,
        closeTs: m.closeTs,
        touchedAt: m.touchedAt,
      }));
  }
  async setPrice(pool: string, price: string, nowSec: number) {
    for (const m of this.markets) {
      if (m.state === "open" && m.referencePool === pool) {
        m.lastPrice = price;
        m.priceUpdatedAt = nowSec;
      }
    }
  }
  async setTouchedAt(id: string, touchedAt: number) {
    const m = this.markets.find((x) => x.id === id);
    if (m && m.touchedAt === null) m.touchedAt = touchedAt;
  }
}

export class FakeChain implements ChainGateway {
  created: ChainMarketInput[] = [];
  address: string | null = null;
  fail = false;
  async createMarket(input: ChainMarketInput) {
    this.created.push(input);
    if (this.fail) throw new Error("rpc down");
    return this.address === null ? null : { address: this.address };
  }
}
