import { z } from "zod";

const positiveInt = z.number().int().positive();
const bps = z.number().int().min(0).max(10_000);

export const configSchema = z.object({
  market: z.object({
    kLevelsBps: z.array(positiveInt).min(1),
    durationsSec: z.array(positiveInt).min(1),
    minReserveUsd: z.number().positive(),
    minVolumeH1Usd: z.number().positive(),
    minPoolAgeSec: positiveInt,
    maxOpenMarkets: positiveInt,
    openPriceWindowMinutes: positiveInt,
    openPriceMinCandles: positiveInt,
  }),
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
    touchProbeRatio: z.number().gt(0).lte(1),
  }),
  polling: z.object({
    trendingMinutes: positiveInt,
    priceSeconds: positiveInt,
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
    maxOpenMarkets: 20,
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
    touchProbeRatio: 0.97,
  },
  polling: {
    trendingMinutes: 15,
    priceSeconds: 60,
  },
});
