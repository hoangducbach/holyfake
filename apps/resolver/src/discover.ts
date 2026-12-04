import type { HolyfakeConfig } from "@holyfake/config";
import { type Candle, openPrice } from "@holyfake/core";
import type { ChainGateway } from "./chain";
import { checkPool, checkSafety, type FilterName, type Verdict } from "./filters";
import { hashCandles } from "./hash";
import { planMarkets } from "./plan";
import { groupPoolsByToken, pickReferencePool, type TokenGroup } from "./pools";
import { mapSafety } from "./safety";
import type { CachedToken, DiscoverStore, InsertedMarket } from "./store";
import { type Logger, type MarketDataSource, marketKey, type PoolFacts } from "./types";

/** Token safety info is fetched once per token and reused for a day. */
export const TOKEN_INFO_TTL_SEC = 24 * 3600;
const CANDLE_SEC = 60;
/** Candles asked for beyond the P0 window, so a missing minute does not starve the window. */
const EXTRA_CANDLES = 5;

export interface DiscoverDeps {
  source: MarketDataSource;
  store: DiscoverStore;
  chain: ChainGateway;
  now: () => number;
  log: Logger;
  market: HolyfakeConfig["market"];
  /** Errors that must stop the whole run (a rejected API key) instead of skipping one token. */
  isFatal?: (error: unknown) => boolean;
}

export interface DiscoverSummary {
  trendingPools: number;
  tokens: number;
  opened: number;
  /** Tokens rejected, by the first filter they failed. */
  rejected: Partial<Record<FilterName, number>>;
  /** Of those, how many failed because CoinGecko left the field out. */
  absent: Partial<Record<FilterName, number>>;
  alreadyOpen: number;
  capReached: boolean;
  noOpenPrice: number;
  noReferencePool: number;
  infoMissing: number;
  chainErrors: number;
  errors: number;
}

function bump(counts: Partial<Record<FilterName, number>>, key: FilterName): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

function reserveOf(pool: PoolFacts): number {
  return pool.reserveUsd === null ? -1 : Number(pool.reserveUsd);
}

function largestReserve(pools: PoolFacts[]): PoolFacts {
  return pools.reduce((best, p) => (reserveOf(p) > reserveOf(best) ? p : best));
}

async function tokenSafety(
  deps: DiscoverDeps,
  address: string,
  now: number,
): Promise<CachedToken | null> {
  const cached = await deps.store.getToken(address);
  if (
    cached?.safety &&
    cached.safetyFetchedAt !== null &&
    now - cached.safetyFetchedAt < TOKEN_INFO_TTL_SEC
  ) {
    return cached;
  }
  const info = await deps.source.tokenInfo(address);
  if (info === null) return null;
  const fresh: CachedToken = {
    address,
    symbol: info.symbol,
    name: info.name,
    imageUrl: info.imageUrl,
    safety: info.safety,
    safetyFetchedAt: now,
  };
  await deps.store.saveToken(fresh);
  return fresh;
}

async function openOnChain(
  deps: DiscoverDeps,
  market: InsertedMarket,
  summary: DiscoverSummary,
): Promise<void> {
  try {
    const result = await deps.chain.createMarket({ marketId: market.id, ...market });
    if (result) await deps.store.setOnchainAddress(market.id, result.address);
  } catch (error) {
    summary.chainErrors++;
    deps.log.error("chain createMarket failed", {
      marketId: market.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Decides one token: reject it, skip it, or open its missing markets. */
async function discoverToken(
  deps: DiscoverDeps,
  group: TokenGroup,
  state: { count: number; openKeys: Set<string> },
  summary: DiscoverSummary,
  now: number,
  openTs: number,
): Promise<void> {
  const { market } = deps;
  const reject = (verdict: Verdict) => {
    if (verdict.pass) return;
    bump(summary.rejected, verdict.filter);
    if (verdict.reason === "absent") bump(summary.absent, verdict.filter);
  };

  const verdicts = group.pools.map((pool) => ({ pool, verdict: checkPool(pool, market, now) }));
  const passing = verdicts.filter((v) => v.verdict.pass).map((v) => v.pool);
  if (passing.length === 0) {
    const closest = largestReserve(group.pools);
    reject(verdicts.find((v) => v.pool === closest)?.verdict ?? { pass: true });
    return;
  }

  const wanted = market.kLevelsBps.flatMap((k) =>
    market.durationsSec.map((d) => marketKey(group.tokenAddress, k, d)),
  );
  if (wanted.every((key) => state.openKeys.has(key))) {
    summary.alreadyOpen++;
    return;
  }

  const token = await tokenSafety(deps, group.tokenAddress, now);
  if (token === null || token.safety === null) {
    summary.infoMissing++;
    return;
  }
  const safetyVerdict = checkSafety(largestReserve(passing), mapSafety(token.safety));
  if (!safetyVerdict.pass) {
    reject(safetyVerdict);
    return;
  }

  const tokenPools = await deps.source.tokenPools(group.tokenAddress);
  const reference = pickReferencePool(tokenPools, group.tokenAddress, market, now);
  if (reference === null) {
    summary.noReferencePool++;
    return;
  }

  const windowStart = openTs - market.openPriceWindowMinutes * CANDLE_SEC;
  const fetched = await deps.source.candles(reference.address, {
    beforeTimestamp: openTs - 1,
    limit: market.openPriceWindowMinutes + EXTRA_CANDLES,
  });
  const evidence = uniqueByTime(fetched.filter((c) => c.t >= windowStart && c.t < openTs));
  const p0 = openPrice(evidence, openTs, {
    windowMinutes: market.openPriceWindowMinutes,
    minCandles: market.openPriceMinCandles,
  });
  if (p0 === null) {
    summary.noOpenPrice++;
    return;
  }

  const drafts = planMarkets({
    tokenAddress: group.tokenAddress,
    p0,
    openTs,
    kLevelsBps: market.kLevelsBps,
    durationsSec: market.durationsSec,
    openKeys: state.openKeys,
    openCount: state.count,
    maxOpen: market.maxOpenMarkets,
  });
  if (drafts.length === 0) return;

  const inserted = await deps.store.insertMarkets(
    {
      tokenAddress: group.tokenAddress,
      referencePool: reference.address,
      p0,
      p0DataHash: hashCandles(evidence),
      candles: evidence,
      drafts,
    },
    market.maxOpenMarkets,
  );
  state.count += inserted.length;
  summary.opened += inserted.length;
  for (const m of inserted) {
    state.openKeys.add(marketKey(m.tokenAddress, m.kBps, m.durationSec));
    await openOnChain(deps, m, summary);
  }
}

function uniqueByTime(candles: Candle[]): Candle[] {
  return [...new Map(candles.map((c) => [c.t, c])).values()].sort((a, b) => a.t - b.t);
}

/**
 * One discovery pass. Idempotent: every decision starts from the markets already open, and the
 * store enforces the cap and the unique keys again at insert time.
 */
export async function runDiscover(deps: DiscoverDeps): Promise<DiscoverSummary> {
  const now = deps.now();
  const openTs = now - (now % CANDLE_SEC) + CANDLE_SEC;
  const summary: DiscoverSummary = {
    trendingPools: 0,
    tokens: 0,
    opened: 0,
    rejected: {},
    absent: {},
    alreadyOpen: 0,
    capReached: false,
    noOpenPrice: 0,
    noReferencePool: 0,
    infoMissing: 0,
    chainErrors: 0,
    errors: 0,
  };

  const trending = await deps.source.trendingPools();
  const groups = groupPoolsByToken(trending);
  summary.trendingPools = trending.length;
  summary.tokens = groups.length;

  const existing = await deps.store.openMarkets();
  const state = { count: existing.count, openKeys: new Set(existing.keys) };

  for (const group of groups) {
    if (state.count >= deps.market.maxOpenMarkets) {
      summary.capReached = true;
      break;
    }
    try {
      await discoverToken(deps, group, state, summary, now, openTs);
    } catch (error) {
      if (deps.isFatal?.(error)) throw error;
      summary.errors++;
      deps.log.error("discover failed for token", {
        token: group.tokenAddress,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return summary;
}
