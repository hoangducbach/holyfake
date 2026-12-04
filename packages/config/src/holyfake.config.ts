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
    /**
     * Limits for every RPC request of one process (resolver or api). Public devnet allows about
     * 100 requests per 10 s per IP and 40 per 10 s for any one method; 429s come back above that.
     */
    rpc: z.object({
      maxConcurrent: positiveInt,
      minSpacingMs: z.number().int().min(0),
      maxRetries: z.number().int().min(0),
      baseDelayMs: positiveInt,
      maxDelayMs: positiveInt,
    }),
    /**
     * When opening markets with chain writes on, wait for the next minute if fewer than this many
     * seconds remain before open_ts, so every create can land before open_ts.
     */
    minCreateWindowSec: z.number().int().min(0).max(55),
  }),
  /** POST /faucet: test USDC for people trying the app. */
  faucet: z.object({
    amountUsdc: z.number().positive(),
    /** One grant per wallet per this many seconds. */
    perWalletCooldownSec: positiveInt,
    /** Grants per client IP per hour. */
    perIpPerHour: positiveInt,
    /** Devnet SOL sent with the USDC, only to a wallet holding less than this. */
    sol: z.number().positive(),
    /** The faucet refuses when the resolver wallet, which pays for markets, holds less than this. */
    resolverMinSol: z.number().positive(),
  }),
  /** Solana Actions (Blinks): GET and POST /actions/markets/:id. */
  blinks: z
    .object({
      /** Preset buy buttons, USDC. */
      presetsUsdc: z.array(z.number().positive()).min(1),
      /** Range of a buy's USDC amount, custom amounts included. */
      minUsdc: z.number().positive(),
      maxUsdc: z.number().positive(),
      /** max_cost is the quoted total plus this much. */
      slippageBps: bps,
      /** POST requests per client IP per minute. */
      perIpPerMinute: positiveInt,
      /** Value of the X-Action-Version header: the actions-spec release this follows. */
      actionVersion: z.string().min(1),
      /** CAIP-2 id sent in X-Blockchain-Ids. Tells clients which cluster the transactions are for. */
      blockchainId: z.string().min(1),
    })
    .refine(
      (b) => b.minUsdc <= b.maxUsdc && b.presetsUsdc.every((p) => p >= b.minUsdc && p <= b.maxUsdc),
      {
        message: "presetsUsdc must lie within minUsdc..maxUsdc",
        path: ["presetsUsdc"],
      },
    ),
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
    // 4 requests a second at most: under both the per-IP and the per-method devnet limit.
    rpc: { maxConcurrent: 2, minSpacingMs: 250, maxRetries: 5, baseDelayMs: 500, maxDelayMs: 8000 },
    minCreateWindowSec: 45,
  },
  faucet: {
    amountUsdc: 1_000,
    perWalletCooldownSec: 3600,
    perIpPerHour: 5,
    sol: 0.02,
    resolverMinSol: 0.5,
  },
  blinks: {
    presetsUsdc: [5, 10],
    minUsdc: 1,
    maxUsdc: 100,
    slippageBps: 100,
    perIpPerMinute: 10,
    actionVersion: "2.4",
    // Devnet genesis hash in CAIP-2 form (BLOCKCHAIN_IDS.devnet in @solana/actions).
    blockchainId: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  },
});
