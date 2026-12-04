import { z } from "zod";

const positiveInt = z.number().int().positive();
const bps = z.number().int().min(0).max(10_000);

export const configSchema = z.object({
  market: z
    .object({
      kLevelsBps: z.array(positiveInt).min(1),
      durationsSec: z.array(positiveInt).min(1),
      minReserveUsd: z.number().positive(),
      minVolumeH1Usd: z.number().positive(),
      minPoolAgeSec: positiveInt,
      maxOpenMarkets: positiveInt,
      /**
       * (K, duration) pairs in the order markets are opened. Breadth-first: each pair is opened for
       * every trending token before the next pair, so the cap is spread across tokens.
       */
      openPriority: z.array(z.object({ kBps: positiveInt, durationSec: positiveInt })).min(1),
      openPriceWindowMinutes: positiveInt,
      openPriceMinCandles: positiveInt,
    })
    .refine(
      (m) =>
        m.openPriority.every(
          (p) => m.kLevelsBps.includes(p.kBps) && m.durationsSec.includes(p.durationSec),
        ),
      { message: "openPriority must only use kLevelsBps x durationsSec", path: ["openPriority"] },
    ),
  pricing: z.object({
    lmsrLiquidityUsdc: z.number().positive(),
    tradeFeeBps: bps,
    maxTradeUsdc: z.number().positive(),
  }),
  settle: z.object({
    settleDelaySec: positiveInt,
    settlePriceWindowMinutes: positiveInt,
    settlePriceMinCandles: positiveInt,
    reviewGapMinutes: positiveInt,
    challengePeriodSec: positiveInt,
  }),
  polling: z.object({
    trendingMinutes: positiveInt,
    priceSeconds: positiveInt,
  }),
  /** On-chain settings. Fee, liquidity, trade limit and challenge period come from the sections above. */
  chain: z.object({
    /** Config.resolve_timeout_sec: anyone may void a market still open this long after close_ts. 1 h to 30 days. */
    resolveTimeoutSec: z
      .number()
      .int()
      .min(3600)
      .max(30 * 86_400),
    /** Config.review_timeout_sec: anyone may void a market under review this long. 1 h to 30 days. */
    reviewTimeoutSec: z
      .number()
      .int()
      .min(3600)
      .max(30 * 86_400),
    /** Test USDC the setup script mints into the treasury, and the level the resolver tops it up to. */
    treasuryFundUsdc: z.number().positive(),
    /** How often the resolver mirrors database decisions onto the chain. */
    syncSeconds: positiveInt,
    /** How long the api reuses Market accounts read from the chain. */
    accountCacheSeconds: positiveInt,
  }),
  /** POST /faucet: test USDC for people trying the app. */
  faucet: z.object({
    amountUsdc: z.number().positive(),
    /** One grant per wallet per this many seconds. */
    perWalletCooldownSec: positiveInt,
    /** Grants per client IP per hour. */
    perIpPerHour: positiveInt,
  }),
});

export type HolyfakeConfig = z.infer<typeof configSchema>;

export const config: HolyfakeConfig = configSchema.parse({
  market: {
    kLevelsBps: [2500, 5000, 10000],
    durationsSec: [3600, 14400],
    minReserveUsd: 50_000,
    minVolumeH1Usd: 10_000,
    minPoolAgeSec: 7200,
    // Each on-chain market costs rent that is not reclaimed; 12 keeps devnet SOL use low.
    maxOpenMarkets: 12,
    openPriority: [
      { kBps: 5000, durationSec: 14400 },
      { kBps: 5000, durationSec: 3600 },
      { kBps: 2500, durationSec: 3600 },
      { kBps: 10000, durationSec: 14400 },
      { kBps: 2500, durationSec: 14400 },
      { kBps: 10000, durationSec: 3600 },
    ],
    openPriceWindowMinutes: 5,
    openPriceMinCandles: 3,
  },
  pricing: {
    lmsrLiquidityUsdc: 100,
    tradeFeeBps: 100,
    maxTradeUsdc: 100,
  },
  settle: {
    settleDelaySec: 120,
    settlePriceWindowMinutes: 5,
    settlePriceMinCandles: 3,
    reviewGapMinutes: 10,
    challengePeriodSec: 300,
  },
  polling: {
    trendingMinutes: 15,
    priceSeconds: 60,
  },
  chain: {
    resolveTimeoutSec: 86_400,
    reviewTimeoutSec: 3 * 86_400,
    treasuryFundUsdc: 1_000_000,
    syncSeconds: 10,
    accountCacheSeconds: 5,
  },
  faucet: {
    amountUsdc: 1_000,
    perWalletCooldownSec: 3600,
    perIpPerHour: 5,
  },
});
