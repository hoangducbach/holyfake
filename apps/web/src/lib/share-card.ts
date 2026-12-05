import type { Market, Outcome } from "@/data/types";
import { labels } from "../data/labels";
import { formatDuration, formatKLevel, formatPercent } from "./format";
import type { PositionStatus } from "./positions";
import { appPath } from "./routes";

/** One million USDC in micro-USDC, less one. Nothing a person can win here is larger. */
export const MAX_SHARE_MICRO = 999_999_999_999n;

const DEFAULT_ORIGIN = "http://localhost:3000";
const MAX_SYMBOL = 12;

/**
 * The share card's one free parameter: what the person received, in micro-USDC. Absent means the
 * card shows the result without an amount. null means the value is not acceptable.
 */
export function parseShareAmount(raw: string | null): { amount: bigint | null } | null {
  if (raw === null) return { amount: null };
  if (!/^[1-9][0-9]{0,11}$/.test(raw)) return null;
  const amount = BigInt(raw);
  return amount <= MAX_SHARE_MICRO ? { amount } : null;
}

const withAmount = (path: string, amount: bigint | null) =>
  amount === null ? path : `${path}?w=${amount}`;

export const shareImagePath = (marketId: string, amount: bigint | null) =>
  withAmount(appPath(`/markets/${marketId}/share-card`), amount);

/** The page that is shared. Its meta tags point at the image with the same amount. */
export const shareMarketPath = (marketId: string, amount: bigint | null) =>
  withAmount(appPath(`/markets/${marketId}`), amount);

/**
 * The result a card may show: the market is finalized, or proposed with its challenge period over
 * (claims are open and the first claim finalizes it). null for every other state.
 */
export function finalOutcome(market: Market, nowSec: number): Outcome | null {
  if (market.state === "finalized") return market.settlement.outcome;
  if (market.state === "proposed" && nowSec >= market.settlement.claimsOpenTs) {
    return market.settlement.outcome;
  }
  return null;
}

/**
 * The price of the winning outcome at close, a decimal string. The API computes it from the
 * market account on chain, where trading stops at close, so for a market that has one it is the
 * closing price. Without an account the API sends placeholders, so there is no honest number.
 */
export function closingOdds(market: Market, outcome: Outcome): string | null {
  return market.chain ? market.prices[outcome] : null;
}

/**
 * A symbol the card font can draw, at most 12 characters. Emoji and non-Latin scripts are dropped;
 * a symbol that is empty after that falls back to the start and end of the token address.
 */
export function displaySymbol(symbol: string, address: string): string {
  const clean = symbol
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7e¡-ÿ]/g, "")
    .trim();
  if (clean === "") return `${address.slice(0, 4)}…${address.slice(-4)}`;
  return clean.length > MAX_SYMBOL ? `${clean.slice(0, MAX_SYMBOL - 1)}…` : clean;
}

/** `$SYMBOL` when X would link it as a cashtag (letters and digits, starting with a letter). */
export function cashtag(symbol: string): string {
  return /^[A-Za-z][A-Za-z0-9]{0,11}$/.test(symbol) ? `$${symbol}` : symbol;
}

/**
 * A font size at which `text` fits `width` px on one line: the largest up to `max`, never below
 * `min`. Assumes 0.6 em per character, a little wide for Fredoka digits.
 */
export function fitFontSize(
  text: string,
  { max, min, width }: { max: number; min: number; width: number },
): number {
  return Math.max(min, Math.min(max, Math.floor(width / (Math.max(text.length, 1) * 0.6))));
}

/** The draft post: the call, the odds when they are known, and the tag. */
export function shareDraft(input: {
  outcome: Outcome;
  symbol: string;
  kBps: number;
  durationSec: number;
  odds: string | null;
}): string {
  const target = labels.market.target(formatKLevel(input.kBps), formatDuration(input.durationSec));
  return [
    labels.share.postText[input.outcome](cashtag(input.symbol), target),
    input.odds === null ? null : labels.share.postOdds(formatPercent(input.odds)),
    labels.share.postTag,
  ]
    .filter((part) => part !== null)
    .join(" ");
}

export function xIntentUrl(text: string, url: string): string {
  return `https://x.com/intent/post?${new URLSearchParams({ text, url })}`;
}

/** The public origin of this site, from `NEXT_PUBLIC_SITE_URL`. A missing or unusable value gives the local app. */
export function siteOrigin(raw: string | undefined): string {
  try {
    const url = new URL(raw ?? "");
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : DEFAULT_ORIGIN;
  } catch {
    return DEFAULT_ORIGIN;
  }
}

/** The share of a position: only a winner who can claim, never a refund. Carries what the claim pays. */
export function shareOfPosition(status: PositionStatus): { amount: bigint } | null {
  return status.kind === "claimable" && !status.refund ? { amount: status.amount } : null;
}
