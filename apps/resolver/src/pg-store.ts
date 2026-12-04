import { and, type Db, eq, isNull, lte, schema, sql } from "@holyfake/db";

import type {
  CachedToken,
  DiscoverStore,
  InsertedMarket,
  NewMarkets,
  OpenMarket,
  PriceStore,
} from "./store";
import { marketKey } from "./types";

const { tokens, markets, marketCandles } = schema;

/** Serialises concurrent discover runs at insert time, so the cap check and the inserts are atomic. */
const INSERT_LOCK_KEY = 7_452_002;

export function createPgStore(db: Db): DiscoverStore & PriceStore {
  return {
    async openMarkets() {
      const rows = await db
        .select({ address: tokens.address, kBps: markets.kBps, durationSec: markets.durationSec })
        .from(markets)
        .innerJoin(tokens, eq(markets.tokenId, tokens.id))
        .where(eq(markets.state, "open"));
      return {
        count: rows.length,
        keys: rows.map((r) => marketKey(r.address, r.kBps, r.durationSec)),
      };
    },

    async getToken(address): Promise<CachedToken | null> {
      const [row] = await db.select().from(tokens).where(eq(tokens.address, address));
      if (!row) return null;
      return {
        address: row.address,
        symbol: row.symbol,
        name: row.name,
        imageUrl: row.imageUrl,
        safety: row.safety,
        safetyFetchedAt: row.safetyFetchedAt,
      };
    },

    async saveToken(token) {
      const values = {
        symbol: token.symbol,
        name: token.name,
        imageUrl: token.imageUrl,
        safety: token.safety,
        safetyFetchedAt: token.safetyFetchedAt,
      };
      await db
        .insert(tokens)
        .values({ address: token.address, ...values })
        .onConflictDoUpdate({ target: tokens.address, set: values });
    },

    async insertMarkets(input: NewMarkets, maxOpen) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(${INSERT_LOCK_KEY})`);
        const [token] = await tx
          .select()
          .from(tokens)
          .where(eq(tokens.address, input.tokenAddress));
        if (!token) throw new Error(`token ${input.tokenAddress} is not saved`);
        const [counted] = await tx
          .select({ open: sql<number>`count(*)::int` })
          .from(markets)
          .where(eq(markets.state, "open"));
        let room = Math.max(0, maxOpen - (counted?.open ?? 0));
        const inserted: InsertedMarket[] = [];
        for (const draft of input.drafts) {
          if (room === 0) break;
          const [row] = await tx
            .insert(markets)
            .values({
              tokenId: token.id,
              referencePool: input.referencePool,
              p0: input.p0,
              k: draft.k,
              kBps: draft.kBps,
              durationSec: draft.durationSec,
              openTs: draft.openTs,
              closeTs: draft.closeTs,
              p0DataHash: input.p0DataHash,
            })
            .onConflictDoNothing()
            .returning({ id: markets.id });
          if (!row) continue;
          room--;
          if (input.candles.length > 0) {
            await tx
              .insert(marketCandles)
              .values(input.candles.map((c) => ({ marketId: row.id, ...c })));
          }
          inserted.push({
            ...draft,
            id: row.id,
            tokenAddress: input.tokenAddress,
            referencePool: input.referencePool,
            p0: input.p0,
          });
        }
        return inserted;
      });
    },

    async setOnchainAddress(marketId, address) {
      await db.update(markets).set({ onchainAddress: address }).where(eq(markets.id, marketId));
    },

    async closeExpired(nowSec) {
      const rows = await db
        .update(markets)
        .set({ state: "closed" })
        .where(and(eq(markets.state, "open"), lte(markets.closeTs, nowSec)))
        .returning({ id: markets.id });
      return rows.length;
    },

    async listOpen(): Promise<OpenMarket[]> {
      return db
        .select({
          id: markets.id,
          referencePool: markets.referencePool,
          k: markets.k,
          openTs: markets.openTs,
          closeTs: markets.closeTs,
          touchedAt: markets.touchedAt,
        })
        .from(markets)
        .where(eq(markets.state, "open"))
        .orderBy(markets.closeTs, markets.id);
    },

    async setPrice(poolAddress, price, nowSec) {
      await db
        .update(markets)
        .set({ lastPrice: price, priceUpdatedAt: nowSec })
        .where(and(eq(markets.state, "open"), eq(markets.referencePool, poolAddress)));
    },

    async setTouchedAt(marketId, touchedAt) {
      await db
        .update(markets)
        .set({ touchedAt })
        .where(and(eq(markets.id, marketId), isNull(markets.touchedAt)));
    },
  };
}
