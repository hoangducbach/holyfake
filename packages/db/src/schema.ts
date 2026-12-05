import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Prices, P0 and K are decimal strings: `numeric` for the values the API serves and `text` for
 * candle evidence, which must keep CoinGecko's digits verbatim so the stored hash can be re-checked.
 * Every domain time is unix seconds in a bigint (`mode: "number"`; 2^53 seconds is far away).
 */
const unixSeconds = (name: string) => bigint(name, { mode: "number" });

export const marketState = pgEnum("market_state", [
  "open",
  "closed",
  "proposed",
  "under_review",
  "finalized",
  "voided",
]);

export const marketOutcome = pgEnum("market_outcome", ["MISS", "HOLD", "FAKE"]);

export type TokenSafety = {
  mint_authority: string | null | undefined;
  freeze_authority: string | null | undefined;
  is_honeypot: boolean | string | null | undefined;
  launchpad_details?: {
    completed?: boolean | null;
    graduation_percentage?: number | null;
  } | null;
};

export const tokens = pgTable("tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  address: text("address").notNull().unique(),
  symbol: text("symbol"),
  name: text("name"),
  imageUrl: text("image_url"),
  /** Raw CoinGecko safety fields, kept raw so a mapping fix applies to cached rows too. */
  safety: jsonb("safety").$type<TokenSafety>(),
  safetyFetchedAt: unixSeconds("safety_fetched_at"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const markets = pgTable(
  "markets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenId: uuid("token_id")
      .notNull()
      .references(() => tokens.id),
    referencePool: text("reference_pool").notNull(),
    p0: numeric("p0").notNull(),
    k: numeric("k").notNull(),
    kBps: integer("k_bps").notNull(),
    durationSec: integer("duration_sec").notNull(),
    openTs: unixSeconds("open_ts").notNull(),
    closeTs: unixSeconds("close_ts").notNull(),
    state: marketState("state").notNull().default("open"),
    touchedAt: unixSeconds("touched_at"),
    /** sha256 of the candles stored in `market_candles` for this market. */
    p0DataHash: text("p0_data_hash").notNull(),
    lastPrice: numeric("last_price"),
    priceUpdatedAt: unixSeconds("price_updated_at"),
    /** The Market PDA, written once the resolver has read the account back from the chain. */
    onchainAddress: text("onchain_address"),
    /** Outcome mints (MISS, HOLD, FAKE), written with `onchainAddress`. */
    mintMiss: text("mint_miss"),
    mintHold: text("mint_hold"),
    mintFake: text("mint_fake"),
    /** The chain shows the market Finalized or Voided: the resolver has nothing left to send. */
    onchainSettled: boolean("onchain_settled").notNull().default(false),
    /** Result of the settle job. All null until the market is `proposed`. */
    outcome: marketOutcome("outcome"),
    settlePrice: numeric("settle_price"),
    /** Official touch: some candle close or the settle price reached K. Not the live label `touchedAt`. */
    touched: boolean("touched"),
    held: boolean("held"),
    proposedAt: unixSeconds("proposed_at"),
    /** Why the market is `under_review`; null otherwise. */
    reviewReason: text("review_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("markets_token_k_duration_open_ts_key").on(
      t.tokenId,
      t.kBps,
      t.durationSec,
      t.openTs,
    ),
    uniqueIndex("markets_one_open_per_token_k_duration")
      .on(t.tokenId, t.kBps, t.durationSec)
      .where(sql`${t.state} = 'open'`),
    index("markets_state_close_ts_idx").on(t.state, t.closeTs),
    check("markets_close_after_open", sql`${t.closeTs} = ${t.openTs} + ${t.durationSec}`),
  ],
);

/** The candles P0 was computed from, kept as evidence. */
export const marketCandles = pgTable(
  "market_candles",
  {
    marketId: uuid("market_id")
      .notNull()
      .references(() => markets.id),
    t: unixSeconds("t").notNull(),
    o: text("o").notNull(),
    h: text("h").notNull(),
    l: text("l").notNull(),
    c: text("c").notNull(),
    v: text("v").notNull(),
  },
  (t) => [primaryKey({ columns: [t.marketId, t.t] })],
);

/**
 * Every finished 1-minute candle of a pool that has an unsettled market, shared by all markets of
 * the pool. Values are CoinGecko's digits as text, exactly as core's `candleFromRow` makes them.
 */
export const poolCandles = pgTable(
  "pool_candles",
  {
    poolAddress: text("pool_address").notNull(),
    t: unixSeconds("t").notNull(),
    o: text("o").notNull(),
    h: text("h").notNull(),
    l: text("l").notNull(),
    c: text("c").notNull(),
    v: text("v").notNull(),
  },
  (t) => [primaryKey({ columns: [t.poolAddress, t.t] })],
);

/** When the candles of a pool were last fetched successfully. Settlement waits for a fetch after close_ts. */
export const poolFetches = pgTable("pool_fetches", {
  poolAddress: text("pool_address").primaryKey(),
  fetchedAt: unixSeconds("fetched_at").notNull(),
});

export const tradeKind = pgEnum("trade_kind", ["buy", "sell", "mint_set", "merge_set"]);

/**
 * One `Traded` event of the program, read once from the chain. Amounts are the event's integers in
 * micro units (6 decimals); `id` follows chain order within one poll, so `slot, id` orders trades.
 */
export const marketTrades = pgTable(
  "market_trades",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    marketId: uuid("market_id")
      .notNull()
      .references(() => markets.id),
    signature: text("signature").notNull(),
    /** Position among the `Traded` events of the transaction, from 0. */
    index: integer("index").notNull(),
    slot: bigint("slot", { mode: "number" }).notNull(),
    ts: unixSeconds("ts").notNull(),
    wallet: text("wallet").notNull(),
    kind: tradeKind("kind").notNull(),
    /** null for a set. */
    outcome: marketOutcome("outcome"),
    tokensMicro: numeric("tokens_micro").notNull(),
    usdcMicro: numeric("usdc_micro").notNull(),
    feeMicro: numeric("fee_micro").notNull(),
  },
  (t) => [
    uniqueIndex("market_trades_signature_index_key").on(t.signature, t.index),
    index("market_trades_market_slot_idx").on(t.marketId, t.slot, t.id),
  ],
);

/** The newest transaction of a market's address already read: the next poll reads only newer ones. */
export const marketTradeCursors = pgTable("market_trade_cursors", {
  marketId: uuid("market_id")
    .primaryKey()
    .references(() => markets.id),
  signature: text("signature").notNull(),
});

/** The settle proof, written once. `json` is served verbatim and `sha256` is its hash. */
export const marketProofs = pgTable("market_proofs", {
  marketId: uuid("market_id")
    .primaryKey()
    .references(() => markets.id),
  json: text("json").notNull(),
  sha256: text("sha256").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
