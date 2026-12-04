import { and, asc, type Db, desc, eq, gt, gte, lt, lte, schema } from "@holyfake/db";
import type { MarketRepo, MarketRow } from "./markets";

const { markets, tokens, poolCandles, marketProofs } = schema;

const ENDED_WINDOW_SEC = 24 * 3600;

const columns = {
  id: markets.id,
  onchainAddress: markets.onchainAddress,
  tokenAddress: tokens.address,
  tokenSymbol: tokens.symbol,
  tokenName: tokens.name,
  tokenImageUrl: tokens.imageUrl,
  referencePool: markets.referencePool,
  p0: markets.p0,
  k: markets.k,
  kBps: markets.kBps,
  durationSec: markets.durationSec,
  openTs: markets.openTs,
  closeTs: markets.closeTs,
  state: markets.state,
  touchedAt: markets.touchedAt,
  lastPrice: markets.lastPrice,
  priceUpdatedAt: markets.priceUpdatedAt,
  outcome: markets.outcome,
  settlePrice: markets.settlePrice,
  touched: markets.touched,
  held: markets.held,
  proposedAt: markets.proposedAt,
  reviewReason: markets.reviewReason,
  proofSha256: marketProofs.sha256,
} as const;

/** Reads Postgres only. The API never calls CoinGecko. */
export function createPgMarketRepo(db: Db): MarketRepo {
  const base = () =>
    db
      .select(columns)
      .from(markets)
      .innerJoin(tokens, eq(markets.tokenId, tokens.id))
      .leftJoin(marketProofs, eq(marketProofs.marketId, markets.id));
  return {
    async listOpen(nowSec): Promise<MarketRow[]> {
      return base()
        .where(and(eq(markets.state, "open"), gt(markets.closeTs, nowSec)))
        .orderBy(asc(markets.closeTs), asc(markets.kBps), asc(markets.id));
    },
    async listEnded(nowSec): Promise<MarketRow[]> {
      return base()
        .where(and(lte(markets.closeTs, nowSec), gt(markets.closeTs, nowSec - ENDED_WINDOW_SEC)))
        .orderBy(desc(markets.closeTs), asc(markets.kBps), asc(markets.id));
    },
    async get(id): Promise<MarketRow | null> {
      const [row] = await base().where(eq(markets.id, id));
      return row ?? null;
    },
    async candles(pool, from, to) {
      return db
        .select({
          t: poolCandles.t,
          o: poolCandles.o,
          h: poolCandles.h,
          l: poolCandles.l,
          c: poolCandles.c,
          v: poolCandles.v,
        })
        .from(poolCandles)
        .where(
          and(eq(poolCandles.poolAddress, pool), gte(poolCandles.t, from), lt(poolCandles.t, to)),
        )
        .orderBy(asc(poolCandles.t));
    },
    async proof(marketId) {
      const [row] = await db
        .select({ json: marketProofs.json, sha256: marketProofs.sha256 })
        .from(marketProofs)
        .where(eq(marketProofs.marketId, marketId));
      return row ?? null;
    },
  };
}
