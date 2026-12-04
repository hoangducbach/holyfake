import { z } from "zod";
import { candleSchema } from "./candle";

/**
 * Response shapes of the public API. The web app imports these schemas (and the inferred types)
 * from here, so the contract lives in one file. All timestamps are unix seconds. Prices, P0 and K
 * are decimal strings, never numbers.
 */

const decimalString = z.string();
const unixSeconds = z.number().int();

export const marketStateSchema = z.enum([
  "open",
  "closed",
  "proposed",
  "under_review",
  "finalized",
  "voided",
]);

export const outcomeSchema = z.enum(["MISS", "HOLD", "FAKE"]);

export const attributionSchema = z.object({
  text: z.literal("Data by CoinGecko API"),
  url: z.literal("https://www.coingecko.com/en/api"),
});

export const tokenSchema = z.object({
  address: z.string(),
  symbol: z.string().nullable(),
  name: z.string().nullable(),
  imageUrl: z.string().nullable(),
});

export const outcomePricesSchema = z.object({
  /** Never got there. */
  miss: decimalString,
  /** Real pump. */
  hold: decimalString,
  /** Fake pump. */
  fake: decimalString,
});

export const marketSchema = z.object({
  id: z.uuid(),
  token: tokenSchema,
  referencePool: z.string(),
  p0: decimalString,
  k: decimalString,
  kBps: z.number().int(),
  durationSec: z.number().int(),
  openTs: unixSeconds,
  closeTs: unixSeconds,
  /** Seconds until close_ts at the time of the response, never below 0. */
  timeLeftSec: z.number().int().nonnegative(),
  state: marketStateSchema,
  /** Open time of the first 1-minute candle that closed at or above K, once there is one. */
  touchedAt: unixSeconds.nullable(),
  /** Last pool price in USD. Can be old: read it with `priceUpdatedAt`. null before the first price. */
  lastPrice: decimalString.nullable(),
  /** When `lastPrice` was received. Not refreshed if no new price arrives. */
  priceUpdatedAt: unixSeconds.nullable(),
  /** MISS, HOLD or FAKE. null until the market is proposed. */
  outcome: outcomeSchema.nullable(),
  /** Settle price S (VWAP of the last 5 minutes). null until proposed. */
  settlePrice: decimalString.nullable(),
  /** Official result: a candle closed at or above K, or S did. null until proposed. Not the live `touchedAt` label. */
  touched: z.boolean().nullable(),
  /** S at or above K. null until proposed. */
  held: z.boolean().nullable(),
  proposedAt: unixSeconds.nullable(),
  /** proposedAt plus the challenge period: when the market can be finalized. */
  claimableAt: unixSeconds.nullable(),
  /** Why the market is under review, e.g. "candle_gap". null otherwise. */
  reviewReason: z.string().nullable(),
  /** sha256 of the proof file, once there is one. */
  proofSha256: z.string().nullable(),
  /** Path of the proof file on this API (`/markets/:id/proof`), or null before there is one. */
  proofUrl: z.string().nullable(),
  outcomePrices: outcomePricesSchema,
  /** FAKE / (HOLD + FAKE) as a decimal fraction, e.g. "0.5". */
  dumpChance: decimalString.nullable(),
  attribution: attributionSchema,
});

export const marketListSchema = z.object({
  markets: z.array(marketSchema),
  serverTime: unixSeconds,
});

export const errorSchema = z.object({
  error: z.enum(["not_found", "invalid_id", "invalid_query"]),
});

export type Market = z.infer<typeof marketSchema>;
export type MarketList = z.infer<typeof marketListSchema>;
export type MarketState = z.infer<typeof marketStateSchema>;
export type OutcomePrices = z.infer<typeof outcomePricesSchema>;
export type ApiError = z.infer<typeof errorSchema>;

export const candleListSchema = z.object({
  candles: z.array(candleSchema),
  attribution: attributionSchema,
});
export type CandleList = z.infer<typeof candleListSchema>;

/** Response header of `GET /markets/:id/proof` that carries the sha256 of the body. */
export const PROOF_SHA256_HEADER = "X-Proof-Sha256";
