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

/** The three outcome-token mints of a market on chain, in outcome order. */
export const outcomeMintsSchema = z.object({
  miss: z.string(),
  hold: z.string(),
  fake: z.string(),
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
  /**
   * On-chain fields. All null when the market has no on-chain address or the API does not read the
   * chain; `usdcMint`, `liquidityB`, `feeBps` and `q` are also null while the account cannot be read.
   */
  onchainAddress: z.string().nullable().optional(),
  /** Outcome mints, derived from `onchainAddress` and `programId`. */
  mints: outcomeMintsSchema.nullable().optional(),
  programId: z.string().nullable().optional(),
  /** The USDC mint of the program's Config. */
  usdcMint: z.string().nullable().optional(),
  /** LMSR liquidity b, micro-USDC. */
  liquidityB: z.string().nullable().optional(),
  /** Trading fee in basis points, from the Config. */
  feeBps: z.number().int().nullable().optional(),
  /** Net outcome tokens issued (MISS, HOLD, FAKE), micro-tokens. With `liquidityB` and `feeBps` this is a full quote input. */
  q: z.tuple([z.string(), z.string(), z.string()]).nullable().optional(),
});

export const marketListSchema = z.object({
  markets: z.array(marketSchema),
  serverTime: unixSeconds,
});

export const errorSchema = z.object({
  error: z.enum([
    "not_found",
    "invalid_id",
    "invalid_query",
    "invalid_wallet",
    "rate_limited",
    "faucet_off",
    "faucet_failed",
    /** The wallet that pays for markets is under its floor; the faucet gives nothing. */
    "faucet_low_funds",
    /** `GET /markets/:id/live` on a market that is no longer open. */
    "market_closed",
  ]),
  /** Only with `rate_limited`: seconds until the caller may try again. */
  retryAfterSec: z.number().int().positive().optional(),
});

/** Response of `POST /faucet`. */
export const faucetResponseSchema = z.object({
  signature: z.string(),
  amountUsdc: z.number(),
  /** Devnet SOL sent with it: 0 when the wallet already held enough. */
  amountSol: z.number(),
});
export type FaucetResponse = z.infer<typeof faucetResponseSchema>;

export type Market = z.infer<typeof marketSchema>;
export type MarketList = z.infer<typeof marketListSchema>;
export type MarketState = z.infer<typeof marketStateSchema>;
export type OutcomeMints = z.infer<typeof outcomeMintsSchema>;
export type OutcomePrices = z.infer<typeof outcomePricesSchema>;
export type ApiError = z.infer<typeof errorSchema>;

export const candleListSchema = z.object({
  candles: z.array(candleSchema),
  attribution: attributionSchema,
});
export type CandleList = z.infer<typeof candleListSchema>;

/**
 * Solana Actions (Blinks), as in actions-spec 2.4: https://github.com/solana-developers/solana-actions
 * A fatal error is any 4xx or 5xx status with this body.
 */
export const actionErrorSchema = z.object({ message: z.string() });
export type ActionError = z.infer<typeof actionErrorSchema>;

export const actionParameterSchema = z.object({
  type: z.literal("number"),
  name: z.string(),
  label: z.string(),
  required: z.boolean(),
  min: z.number(),
  max: z.number(),
});

export const linkedActionSchema = z.object({
  type: z.literal("transaction"),
  href: z.string(),
  label: z.string(),
  parameters: z.array(actionParameterSchema).optional(),
});

/** Response of `GET /actions/markets/:id`. */
export const actionGetResponseSchema = z.object({
  type: z.literal("action"),
  icon: z.string(),
  title: z.string(),
  description: z.string(),
  label: z.string(),
  links: z.object({ actions: z.array(linkedActionSchema) }),
});
export type ActionGetResponse = z.infer<typeof actionGetResponseSchema>;

/** Response of `POST /actions/markets/:id/buy`: `transaction` is base64, unsigned. */
export const actionPostResponseSchema = z.object({
  type: z.literal("transaction"),
  transaction: z.string(),
  message: z.string(),
});
export type ActionPostResponse = z.infer<typeof actionPostResponseSchema>;

/**
 * `GET /markets/:id/live`: Server-Sent Events with the price of the market's reference pool.
 * Event names are the keys of `liveEventSchemas`; each event's `data` is JSON of that schema.
 * docs/measurements/coingecko-websocket-2026-12-05.md has the rules for opening and closing it.
 */
export const livePriceSchema = z.object({
  /** USD price of the pool's base token. */
  price: decimalString,
  /** When the api received it. */
  t: unixSeconds,
  /** "ws": CoinGecko's live stream. "poll": the resolver's last polled price. */
  source: z.enum(["ws", "poll"]),
});

/** The 1-minute candle in progress, from the live stream only. Its `c` changes until the minute ends. */
export const liveCandleSchema = z.object({
  /** Open time of the minute. */
  t: unixSeconds,
  o: decimalString,
  h: decimalString,
  l: decimalString,
  c: decimalString,
  /** USD volume so far. */
  v: decimalString,
});

export const livePollReasonSchema = z.enum([
  /** The api has no CoinGecko key. */
  "no_key",
  /** CoinGecko refused the stream (plan or key). Retried after an hour. */
  "refused",
  /** Today's streaming budget is spent. Live again after 00:00 UTC. */
  "budget_spent",
  /** Other markets' pools hold every live slot. */
  "pool_limit",
  /** Connecting or reconnecting. */
  "connecting",
]);

/** Sent first, then whenever it changes. */
export const liveStatusSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("live") }),
  z.object({ mode: z.literal("poll"), reason: livePollReasonSchema }),
]);

/** The server ends the stream. Close the EventSource: it would otherwise reconnect by itself. */
export const liveEndSchema = z.object({
  reason: z.enum(["market_closed", "max_duration", "server_closing"]),
});

export const liveEventSchemas = {
  price: livePriceSchema,
  candle: liveCandleSchema,
  status: liveStatusSchema,
  end: liveEndSchema,
} as const;

/** `GET /live/stats`: today's streaming spend. Credits are estimated at 0.1 per message. */
export const liveStatsSchema = z.object({
  /** UTC day, YYYY-MM-DD. Counted in memory: an api restart resets it. */
  day: z.string(),
  messages: z.number().int(),
  credits: z.number(),
  creditsPerDay: z.number(),
  budgetSpent: z.boolean(),
  upstream: z.enum(["no_key", "idle", "connecting", "open", "retrying", "refused", "budget_spent"]),
  pools: z.array(
    z.object({ pool: z.string(), viewers: z.number().int(), subscribed: z.boolean() }),
  ),
  streams: z.number().int(),
});

export type LivePrice = z.infer<typeof livePriceSchema>;
export type LiveCandle = z.infer<typeof liveCandleSchema>;
export type LiveStatus = z.infer<typeof liveStatusSchema>;
export type LivePollReason = z.infer<typeof livePollReasonSchema>;
export type LiveEnd = z.infer<typeof liveEndSchema>;
export type LiveStats = z.infer<typeof liveStatsSchema>;

/** Response header of `GET /markets/:id/proof` that carries the sha256 of the body. */
export const PROOF_SHA256_HEADER = "X-Proof-Sha256";

/**
 * Trades of one market, read from the program's `Traded` events on chain.
 * `GET /markets/:id/trades` returns the newest first (at most `trades.pageSize` of them).
 * `GET /markets/:id/trades/stream` is Server-Sent Events: a `trade` event for each new trade, in
 * the order they happened, and one `end` event before the server closes the stream.
 */
export const tradeKindSchema = z.enum(["buy", "sell", "mint_set", "merge_set"]);

export const tradeSchema = z.object({
  /** Transaction signature. With `index` it identifies a trade. */
  signature: z.string(),
  /** Position of this trade among the trades of its transaction, from 0. */
  index: z.number().int().nonnegative(),
  /** Block time, unix seconds. */
  ts: z.number().int(),
  /** The trader's wallet address. */
  wallet: z.string(),
  kind: tradeKindSchema,
  /** The outcome bought or sold. null for a set (one token of each outcome). */
  outcome: outcomeSchema.nullable(),
  /** Outcome tokens moved (of each outcome for a set), as a decimal string. */
  tokens: z.string(),
  /** USDC paid (buy, mint_set) or received (sell, merge_set), fee excluded, as a decimal string. */
  usdc: z.string(),
  /** Trading fee in USDC, as a decimal string. */
  fee: z.string(),
});

export const tradesResponseSchema = z.object({ trades: z.array(tradeSchema) });

export const tradeEndSchema = z.object({
  reason: z.enum(["market_closed", "max_duration", "server_closing"]),
});

export const tradeEventSchemas = {
  trade: tradeSchema,
  end: tradeEndSchema,
} as const;

export type TradeKind = z.infer<typeof tradeKindSchema>;
export type Trade = z.infer<typeof tradeSchema>;
export type TradesResponse = z.infer<typeof tradesResponseSchema>;
export type TradeEnd = z.infer<typeof tradeEndSchema>;
