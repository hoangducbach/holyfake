import { and, asc, type Db, eq, gt, schema } from "@holyfake/db";
import type { MarketRepo, MarketRow } from "./markets";

const { markets, tokens } = schema;

const columns = {
  id: markets.id,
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
} as const;

/** Reads Postgres only. The API never calls CoinGecko. */
export function createPgMarketRepo(db: Db): MarketRepo {
  const base = () =>
    db.select(columns).from(markets).innerJoin(tokens, eq(markets.tokenId, tokens.id));
  return {
    async listOpen(nowSec): Promise<MarketRow[]> {
      return base()
        .where(and(eq(markets.state, "open"), gt(markets.closeTs, nowSec)))
        .orderBy(asc(markets.closeTs), asc(markets.kBps), asc(markets.id));
    },
    async get(id): Promise<MarketRow | null> {
      const [row] = await base().where(eq(markets.id, id));
      return row ?? null;
    },
  };
}
