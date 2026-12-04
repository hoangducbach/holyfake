import { toMicro } from "@holyfake/client";

/** USDC and outcome tokens both have 6 decimals; the chain counts them in micro units. */
const MICRO = 1_000_000n;

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/**
 * An exact micro amount as a decimal: every non-zero digit up to `maxDecimals`, at least two
 * decimals, thousands grouped. Rounds down, so a shown amount is never more than the real one.
 */
export function formatMicro(micro: bigint, maxDecimals = 6): string {
  const whole = micro / MICRO;
  const frac = (micro % MICRO).toString().padStart(6, "0").slice(0, maxDecimals);
  const trimmed = frac.replace(/0+$/, "").padEnd(Math.min(2, maxDecimals), "0");
  return `${grouped.format(whole)}.${trimmed}`;
}

/** The exact amount a wallet pays or gets: "9.999876 USDC". */
export function formatUsdcExact(micro: bigint): string {
  return `${formatMicro(micro)} USDC`;
}

/** Lamports as SOL with at most 3 decimals: "0.512 SOL". */
export function formatSol(lamports: bigint): string {
  return `${formatMicro(lamports / 1_000n, 3)} SOL`;
}

export function formatTokens(micro: bigint): string {
  return formatMicro(micro);
}

/** A number typed into a field, in micro units. Empty, negative or not a number: 0. */
export function toMicroAmount(value: number | undefined): bigint {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return 0n;
  return toMicro(value);
}
