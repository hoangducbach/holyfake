import type { Candle } from "@holyfake/core";
import type { Logger, PoolFacts } from "./types";

export const SOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const NOW = 1_800_000_000;

export function poolFacts(overrides: Partial<PoolFacts> = {}): PoolFacts {
  return {
    address: "pool-1",
    baseToken: "token-1",
    quoteToken: SOL,
    dex: "pumpswap",
    reserveUsd: "150000.5",
    volumeH1Usd: "46000",
    createdAtSec: NOW - 3 * 3600,
    ...overrides,
  };
}

export function candle(t: number, c: string, extra: Partial<Candle> = {}): Candle {
  return { t, o: c, h: c, l: c, c, v: "10", ...extra };
}

export const silentLog: Logger & { lines: { msg: string; fields?: Record<string, unknown> }[] } = {
  lines: [],
  info(msg, fields) {
    this.lines.push({ msg, fields });
  },
  error(msg, fields) {
    this.lines.push({ msg, fields });
  },
};
