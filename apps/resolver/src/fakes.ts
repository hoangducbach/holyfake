import type { Candle, Outcome } from "@holyfake/core";
import type { ChainGateway, ChainMarketInput, FlagReviewInput, ProposeOutcomeInput } from "./chain";
import type {
  CachedToken,
  CandleStore,
  DiscoverStore,
  DueMarket,
  InsertedMarket,
  NewMarkets,
  OpenMarket,
  PoolNeed,
  PriceStore,
  Proposal,
  SettleStore,
  TouchCandidate,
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
    candleWindows: [] as { beforeTimestamp: number; limit: number }[],
  };
  trending: PoolFacts[] = [];
  poolsByToken = new Map<string, PoolFacts[]>();
  infoByToken = new Map<string, TokenInfo | null>();
  candlesByPool = new Map<string, Candle[]>();
  candleErrors = new Map<string, Error>();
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
  async candles(pool: string, window: { beforeTimestamp: number; limit: number }) {
    this.calls.candles.push(pool);
    this.calls.candleWindows.push(window);
    if (this.candleErrors.has(pool)) throw this.candleErrors.get(pool);
    return this.candlesByPool.get(pool) ?? [];
  }
}

export type FakeMarket = InsertedMarket & {
  state: "open" | "closed" | "proposed" | "under_review" | "finalized";
  touchedAt: number | null;
  lastPrice: string | null;
  priceUpdatedAt: number | null;
  onchainAddress: string | null;
  outcome: Outcome | null;
  settlePrice: string | null;
  touched: boolean | null;
  held: boolean | null;
  proposedAt: number | null;
  reviewReason: string | null;
};

const isUnsettled = (m: FakeMarket) => m.state === "open" || m.state === "closed";

export class FakeStore implements DiscoverStore, PriceStore, CandleStore, SettleStore {
  tokens = new Map<string, CachedToken>();
  markets: FakeMarket[] = [];
  candles = new Map<string, Candle[]>();
  fetchedAt = new Map<string, number>();
  proofs = new Map<string, { json: string; sha256: string }>();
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
        outcome: null,
        settlePrice: null,
        touched: null,
        held: null,
        proposedAt: null,
        reviewReason: null,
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
      .map((m) => ({ id: m.id, referencePool: m.referencePool }));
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

  async listCandlePools(): Promise<PoolNeed[]> {
    const pools = new Map<string, PoolNeed>();
    for (const m of this.markets.filter(isUnsettled)) {
      const known = pools.get(m.referencePool);
      const stored = this.candles.get(m.referencePool) ?? [];
      pools.set(m.referencePool, {
        pool: m.referencePool,
        minOpenTs: Math.min(known?.minOpenTs ?? m.openTs, m.openTs),
        maxDurationSec: Math.max(known?.maxDurationSec ?? 0, m.durationSec),
        lastCandleT: stored.length === 0 ? null : Math.max(...stored.map((c) => c.t)),
      });
    }
    return [...pools.values()];
  }
  async upsertCandles(pool: string, candles: Candle[], fetchedAt: number) {
    const byTime = new Map((this.candles.get(pool) ?? []).map((c) => [c.t, c]));
    for (const c of candles) byTime.set(c.t, c);
    this.candles.set(
      pool,
      [...byTime.values()].sort((a, b) => a.t - b.t),
    );
    this.fetchedAt.set(pool, fetchedAt);
  }
  async untouchedMarkets(pool: string): Promise<TouchCandidate[]> {
    return this.markets
      .filter((m) => isUnsettled(m) && m.referencePool === pool && m.touchedAt === null)
      .map(({ id, k, openTs, closeTs }) => ({ id, k, openTs, closeTs }));
  }
  async candlesBetween(pool: string, from: number, to: number) {
    return (this.candles.get(pool) ?? []).filter((c) => c.t >= from && c.t < to);
  }

  async listDue(nowSec: number, delaySec: number): Promise<DueMarket[]> {
    return this.markets
      .filter((m) => isUnsettled(m) && m.closeTs + delaySec <= nowSec)
      .map(({ id, tokenAddress, referencePool, p0, k, kBps, durationSec, openTs, closeTs }) => ({
        id,
        tokenAddress,
        referencePool,
        p0,
        k,
        kBps,
        durationSec,
        openTs,
        closeTs,
      }));
  }
  async poolFetchedAt(pool: string) {
    return this.fetchedAt.get(pool) ?? null;
  }
  async saveProposal(marketId: string, p: Proposal) {
    const m = this.markets.find((x) => x.id === marketId);
    if (!m || !isUnsettled(m)) return false;
    Object.assign(m, {
      state: "proposed",
      outcome: p.outcome,
      settlePrice: p.settlePrice,
      touched: p.touched,
      held: p.held,
      proposedAt: p.proposedAt,
      touchedAt: m.touchedAt ?? p.touchedAt,
    });
    this.proofs.set(marketId, p.proof);
    return true;
  }
  async saveReview(marketId: string, reason: string) {
    const m = this.markets.find((x) => x.id === marketId);
    if (!m || !isUnsettled(m)) return false;
    m.state = "under_review";
    m.reviewReason = reason;
    return true;
  }
  async finalizeDue(nowSec: number, challengePeriodSec: number) {
    let n = 0;
    for (const m of this.markets) {
      if (m.state === "proposed" && (m.proposedAt ?? 0) + challengePeriodSec <= nowSec) {
        m.state = "finalized";
        n++;
      }
    }
    return n;
  }
}

export class FakeChain implements ChainGateway {
  created: ChainMarketInput[] = [];
  proposed: ProposeOutcomeInput[] = [];
  flagged: FlagReviewInput[] = [];
  address: string | null = null;
  fail = false;
  async createMarket(input: ChainMarketInput) {
    this.created.push(input);
    if (this.fail) throw new Error("rpc down");
    return this.address === null ? null : { address: this.address };
  }
  async proposeOutcome(input: ProposeOutcomeInput) {
    this.proposed.push(input);
  }
  async flagReview(input: FlagReviewInput) {
    this.flagged.push(input);
  }
}

/** An open, untouched, unsettled market with a 1 hour period; override what a test cares about. */
export function fakeMarket(over: Partial<FakeMarket> = {}): FakeMarket {
  return {
    id: "m1",
    tokenAddress: "tok",
    referencePool: "pool-1",
    p0: "1",
    k: "1.25",
    kBps: 2500,
    durationSec: 3600,
    openTs: 0,
    closeTs: 3600,
    state: "open",
    touchedAt: null,
    lastPrice: null,
    priceUpdatedAt: null,
    onchainAddress: null,
    outcome: null,
    settlePrice: null,
    touched: null,
    held: null,
    proposedAt: null,
    reviewReason: null,
    ...over,
  };
}
