import type { Trade } from "@holyfake/core";
import { type Db, desc, eq, schema } from "@holyfake/db";
import { type TradeEvent, toTrade } from "./trade-events";

const { marketTrades, marketTradeCursors } = schema;

/** A trade read from a transaction, ready to store. */
export type NewTrade = Omit<TradeEvent, "market"> & { signature: string; slot: number; ts: number };

export interface TradeStore {
  /** The newest signature of the market's address already read, or null before the first read. */
  cursor(marketId: string): Promise<string | null>;
  /**
   * Stores the trades of newly read transactions and moves the cursor, in one transaction. Returns
   * the trades that were not stored before, in the order given.
   */
  save(marketId: string, trades: readonly NewTrade[], cursor: string): Promise<Trade[]>;
  /** The newest `limit` trades of a market, newest first. */
  latest(marketId: string, limit: number): Promise<Trade[]>;
}

const tradeColumns = {
  signature: marketTrades.signature,
  index: marketTrades.index,
  ts: marketTrades.ts,
  wallet: marketTrades.wallet,
  kind: marketTrades.kind,
  outcome: marketTrades.outcome,
  tokensMicro: marketTrades.tokensMicro,
  usdcMicro: marketTrades.usdcMicro,
  feeMicro: marketTrades.feeMicro,
} as const;

export function createPgTradeStore(db: Db): TradeStore {
  return {
    async cursor(marketId) {
      const [row] = await db
        .select({ signature: marketTradeCursors.signature })
        .from(marketTradeCursors)
        .where(eq(marketTradeCursors.marketId, marketId));
      return row?.signature ?? null;
    },
    async save(marketId, trades, cursor) {
      return db.transaction(async (tx) => {
        const inserted =
          trades.length === 0
            ? []
            : await tx
                .insert(marketTrades)
                .values(
                  trades.map((t) => ({
                    marketId,
                    signature: t.signature,
                    index: t.index,
                    slot: t.slot,
                    ts: t.ts,
                    wallet: t.wallet,
                    kind: t.kind,
                    outcome: t.outcome,
                    tokensMicro: t.tokensMicro.toString(),
                    usdcMicro: t.usdcMicro.toString(),
                    feeMicro: t.feeMicro.toString(),
                  })),
                )
                .onConflictDoNothing()
                .returning({ id: marketTrades.id, ...tradeColumns });
        await tx
          .insert(marketTradeCursors)
          .values({ marketId, signature: cursor })
          .onConflictDoUpdate({ target: marketTradeCursors.marketId, set: { signature: cursor } });
        // Identity ids follow the order of the values.
        return inserted.sort((a, b) => a.id - b.id).map(toTrade);
      });
    },
    async latest(marketId, limit) {
      const rows = await db
        .select(tradeColumns)
        .from(marketTrades)
        .where(eq(marketTrades.marketId, marketId))
        .orderBy(desc(marketTrades.slot), desc(marketTrades.id))
        .limit(limit);
      return rows.map(toTrade);
    },
  };
}
