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
  /**
   * GET /markets/:id/live: the api streams one CoinGecko WebSocket (OnchainOHLCV) for pools someone
   * is watching. Each upstream message costs creditsPerMessage of the monthly plan credits.
   */
  live: z.object({
    /** A pool stays subscribed this long after its last viewer leaves. */
    graceSeconds: positiveInt,
    /** Upstream stops for the rest of the UTC day once its messages cost this much. */
    creditsPerDay: z.number().positive(),
    creditsPerMessage: z.number().positive(),
    /** Pools subscribed at once. A new pool takes the slot of the one idle longest, or waits. */
    maxPools: positiveInt,
    maxStreamsPerIp: positiveInt,
    maxStreams: positiveInt,
    /** The server ends a stream this long after it opened; a visible tab reopens it. */
    maxStreamMinutes: positiveInt,
    heartbeatSeconds: positiveInt,
    /** No frame or ping this long: drop the socket and reconnect. The server pings every 10 s. */
    staleSeconds: positiveInt,
    /** After CoinGecko refuses the key or plan, wait this long before trying again. */
    refusedRetrySeconds: positiveInt,
    backoff: z.object({ baseMs: positiveInt, maxMs: positiveInt }),
  }),
  /**
   * GET /markets/:id/trades and its stream. Trades are read from the program's `Traded` events and
   * stored; the chain is polled for a market only while a request or a stream needs it.
   */
  trades: z.object({
    /** Trades GET /markets/:id/trades returns, newest first. */
    pageSize: positiveInt,
    /** How often the chain is polled for a market while at least one stream watches it. */
    pollSeconds: positiveInt,
    /** GET /markets/:id/trades polls the chain first when the market was last polled longer ago. */
    refreshSeconds: positiveInt,
    /** GET waits this long at most for that poll, then answers with what is stored. */
    refreshWaitSeconds: positiveInt,
    /** Signatures read per poll (one getSignaturesForAddress page). The first poll of a market reads this much history. */
    signaturesPerPoll: z.number().int().min(1).max(1000),
    maxStreamsPerIp: positiveInt,
    maxStreams: positiveInt,
    /** The server ends a stream this long after it opened. */
    maxStreamMinutes: positiveInt,
    heartbeatSeconds: positiveInt,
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
    // The multi-pool endpoint is cached 10 s on paid plans: 15 s gets a fresh price on every call.
    priceSeconds: 15,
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
  live: {
    graceSeconds: 30,
    // 30,000 messages a day. Measured: one watched pool costs about 46 credits an hour, plus up to
    // 36 an hour for the socket's ping frames (docs/measurements/coingecko-websocket-2026-12-05.md).
    creditsPerDay: 3000,
    creditsPerMessage: 0.1,
    maxPools: 4,
    maxStreamsPerIp: 4,
    maxStreams: 200,
    maxStreamMinutes: 30,
    heartbeatSeconds: 15,
    staleSeconds: 30,
    refusedRetrySeconds: 3600,
    backoff: { baseMs: 1000, maxMs: 60_000 },
  },
  trades: {
    pageSize: 50,
    pollSeconds: 5,
    refreshSeconds: 15,
    refreshWaitSeconds: 3,
    signaturesPerPoll: 100,
    maxStreamsPerIp: 4,
    maxStreams: 200,
    maxStreamMinutes: 30,
    heartbeatSeconds: 15,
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
