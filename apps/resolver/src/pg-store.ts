import type { Candle } from "@holyfake/core";
import {
  and,
  type Db,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  schema,
  sql,
} from "@holyfake/db";
import type { ChainRow, ChainStore } from "./chain-sync";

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
import { marketKey } from "./types";

const { tokens, markets, marketCandles, poolCandles, poolFetches, marketProofs } = schema;

const UNSETTLED = ["open", "closed"] as const;
/** Rows per insert statement; 7 parameters each stays far below Postgres's 65535 limit. */
const CANDLE_BATCH = 1000;

/** Serialises concurrent discover runs at insert time, so the cap check and the inserts are atomic. */
const INSERT_LOCK_KEY = 7_452_002;

export type PgStore = DiscoverStore & PriceStore & CandleStore & SettleStore & ChainStore;

export function createPgStore(db: Db): PgStore {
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
              onchainAddress: input.onchain?.address ?? null,
              mintMiss: input.onchain?.mints[0] ?? null,
              mintHold: input.onchain?.mints[1] ?? null,
              mintFake: input.onchain?.mints[2] ?? null,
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

    async chainPending(_nowSec): Promise<ChainRow[]> {
      return db
        .select({
          id: markets.id,
          state: markets.state,
          onchainAddress: markets.onchainAddress,
          tokenAddress: tokens.address,
          referencePool: markets.referencePool,
          p0: markets.p0,
          k: markets.k,
          kBps: markets.kBps,
          durationSec: markets.durationSec,
          openTs: markets.openTs,
          closeTs: markets.closeTs,
          p0DataHash: markets.p0DataHash,
          outcome: markets.outcome,
          settlePrice: markets.settlePrice,
          proofSha256: marketProofs.sha256,
        })
        .from(markets)
        .innerJoin(tokens, eq(markets.tokenId, tokens.id))
        .leftJoin(marketProofs, eq(marketProofs.marketId, markets.id))
        .where(
          or(
            // Every open market not on chain: created if its open_ts is still ahead, else removed.
            and(isNull(markets.onchainAddress), eq(markets.state, "open")),
            and(isNotNull(markets.onchainAddress), eq(markets.onchainSettled, false)),
          ),
        )
        .orderBy(markets.openTs, markets.id);
    },

    async setOnchainAddresses(marketId, address, [mintMiss, mintHold, mintFake]) {
      await db
        .update(markets)
        .set({ onchainAddress: address, mintMiss, mintHold, mintFake })
        .where(eq(markets.id, marketId));
    },

    async deleteOrphan(marketId) {
      await db.transaction(async (tx) => {
        const orphan = and(
          eq(markets.id, marketId),
          eq(markets.state, "open"),
          isNull(markets.onchainAddress),
        );
        const [row] = await tx.select({ id: markets.id }).from(markets).where(orphan).for("update");
        if (!row) return;
        await tx.delete(marketCandles).where(eq(marketCandles.marketId, marketId));
        await tx.delete(markets).where(orphan);
      });
    },
    async setOnchainSettled(marketId) {
      await db.update(markets).set({ onchainSettled: true }).where(eq(markets.id, marketId));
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

    async listCandlePools(): Promise<PoolNeed[]> {
      const pools = await db
        .select({
          pool: markets.referencePool,
          minOpenTs: sql<number>`min(${markets.openTs})`.mapWith(Number),
          maxDurationSec: sql<number>`max(${markets.durationSec})`.mapWith(Number),
        })
        .from(markets)
        .where(inArray(markets.state, [...UNSETTLED]))
        .groupBy(markets.referencePool)
        .orderBy(markets.referencePool);
      if (pools.length === 0) return [];
      const lasts = await db
        .select({
          pool: poolCandles.poolAddress,
          last: sql<number>`max(${poolCandles.t})`.mapWith(Number),
        })
        .from(poolCandles)
        .where(
          inArray(
            poolCandles.poolAddress,
            pools.map((p) => p.pool),
          ),
        )
        .groupBy(poolCandles.poolAddress);
      const lastByPool = new Map(lasts.map((l) => [l.pool, l.last]));
      return pools.map((p) => ({ ...p, lastCandleT: lastByPool.get(p.pool) ?? null }));
    },

    async upsertCandles(pool, candles, fetchedAt) {
      await db.transaction(async (tx) => {
        for (let i = 0; i < candles.length; i += CANDLE_BATCH) {
          await tx
            .insert(poolCandles)
            .values(candles.slice(i, i + CANDLE_BATCH).map((c) => ({ poolAddress: pool, ...c })))
            .onConflictDoUpdate({
              target: [poolCandles.poolAddress, poolCandles.t],
              set: {
                o: sql`excluded.o`,
                h: sql`excluded.h`,
                l: sql`excluded.l`,
                c: sql`excluded.c`,
                v: sql`excluded.v`,
              },
            });
        }
        await tx
          .insert(poolFetches)
          .values({ poolAddress: pool, fetchedAt })
          .onConflictDoUpdate({ target: poolFetches.poolAddress, set: { fetchedAt } });
      });
    },

    async untouchedMarkets(pool): Promise<TouchCandidate[]> {
      return db
        .select({
          id: markets.id,
          k: markets.k,
          openTs: markets.openTs,
          closeTs: markets.closeTs,
        })
        .from(markets)
        .where(
          and(
            eq(markets.referencePool, pool),
            inArray(markets.state, [...UNSETTLED]),
            isNull(markets.touchedAt),
          ),
        );
    },

    async candlesBetween(pool, from, to): Promise<Candle[]> {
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
        .orderBy(poolCandles.t);
    },

    async listDue(nowSec, delaySec): Promise<DueMarket[]> {
      return db
        .select({
          id: markets.id,
          tokenAddress: tokens.address,
          referencePool: markets.referencePool,
          p0: markets.p0,
          k: markets.k,
          kBps: markets.kBps,
          durationSec: markets.durationSec,
          openTs: markets.openTs,
          closeTs: markets.closeTs,
        })
        .from(markets)
        .innerJoin(tokens, eq(markets.tokenId, tokens.id))
        .where(and(inArray(markets.state, [...UNSETTLED]), lte(markets.closeTs, nowSec - delaySec)))
        .orderBy(markets.closeTs, markets.id);
    },

    async poolFetchedAt(pool) {
      const [row] = await db
        .select({ fetchedAt: poolFetches.fetchedAt })
        .from(poolFetches)
        .where(eq(poolFetches.poolAddress, pool));
      return row?.fetchedAt ?? null;
    },

    async saveProposal(marketId, p: Proposal) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .update(markets)
          .set({
            state: "proposed",
            outcome: p.outcome,
            settlePrice: p.settlePrice,
            touched: p.touched,
            held: p.held,
            proposedAt: p.proposedAt,
            touchedAt: sql`coalesce(${markets.touchedAt}, ${p.touchedAt}::bigint)`,
          })
          .where(and(eq(markets.id, marketId), inArray(markets.state, [...UNSETTLED])))
          .returning({ id: markets.id });
        if (rows.length === 0) return false;
        await tx
          .insert(marketProofs)
          .values({ marketId, json: p.proof.json, sha256: p.proof.sha256 })
          .onConflictDoNothing();
        return true;
      });
    },

    async saveReview(marketId, reason) {
      const rows = await db
        .update(markets)
        .set({ state: "under_review", reviewReason: reason })
        .where(and(eq(markets.id, marketId), inArray(markets.state, [...UNSETTLED])))
        .returning({ id: markets.id });
      return rows.length > 0;
    },

    async finalizeDue(nowSec, challengePeriodSec) {
      const rows = await db
        .update(markets)
        .set({ state: "finalized" })
        .where(
          and(eq(markets.state, "proposed"), lte(markets.proposedAt, nowSec - challengePeriodSec)),
        )
        .returning({ id: markets.id });
      return rows.length;
    },
  };
}
