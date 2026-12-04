import { sql } from "drizzle-orm";
import {
  bigint,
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
    onchainAddress: text("onchain_address"),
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
