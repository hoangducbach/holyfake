import Decimal from "decimal.js";
import type { MappedSafety } from "./safety";
import type { PoolFacts } from "./types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const QUOTE_TOKENS: ReadonlySet<string> = new Set([SOL_MINT, USDC_MINT]);
/** Dex ids whose pools are bonding curves, seen in /new_pools. A pool there has not graduated. */
export const BONDING_CURVE_DEXES: ReadonlySet<string> = new Set(["pump-fun", "meteora-dbc"]);

export const FILTER_NAMES = [
  "quote_token",
  "reserve",
  "volume",
  "pool_age",
  "graduated",
  "authorities",
  "honeypot",
] as const;
export type FilterName = (typeof FILTER_NAMES)[number];

export type Verdict =
  | { pass: true }
  | { pass: false; filter: FilterName; reason: "failed" | "absent" };

export interface PoolRules {
  minReserveUsd: number;
  minVolumeH1Usd: number;
  minPoolAgeSec: number;
}

const PASS: Verdict = { pass: true };
const fail = (filter: FilterName, reason: "failed" | "absent" = "failed"): Verdict => ({
  pass: false,
  filter,
  reason,
});

function atLeast(value: string | null, min: number, filter: FilterName): Verdict {
  if (value === null) return fail(filter, "absent");
  return new Decimal(value).gte(min) ? PASS : fail(filter);
}

/** Filters 1 to 4. They need only the pool's own numbers. */
export function checkPool(pool: PoolFacts, rules: PoolRules, nowSec: number): Verdict {
  if (!QUOTE_TOKENS.has(pool.quoteToken)) return fail("quote_token");
  const reserve = atLeast(pool.reserveUsd, rules.minReserveUsd, "reserve");
  if (!reserve.pass) return reserve;
  const volume = atLeast(pool.volumeH1Usd, rules.minVolumeH1Usd, "volume");
  if (!volume.pass) return volume;
  if (pool.createdAtSec === null) return fail("pool_age", "absent");
  if (nowSec - pool.createdAtSec < rules.minPoolAgeSec) return fail("pool_age");
  return PASS;
}

/** Filters 5 to 7. They need the token's cached safety info. */
export function checkSafety(pool: PoolFacts, safety: MappedSafety): Verdict {
  if (safety.launchpad === "on_curve" || BONDING_CURVE_DEXES.has(pool.dex)) {
    return fail("graduated");
  }
  if (safety.mintAuthority === "absent" || safety.freezeAuthority === "absent") {
    return fail("authorities", "absent");
  }
  if (safety.mintAuthority === "present" || safety.freezeAuthority === "present") {
    return fail("authorities");
  }
  if (safety.honeypot === "absent") return fail("honeypot", "absent");
  if (safety.honeypot === "flagged") return fail("honeypot");
  return PASS;
}
