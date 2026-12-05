import type { Trade } from "@holyfake/core";
import type { Outcome } from "@/data/types";
import { formatMicro } from "./amounts";
import { outcomeOrder } from "./market";

/**
 * What a wallet paid for the tokens it holds in one market, worked out from the market's trades
 * (`GET /markets/:id/trades`). All money is micro-USDC and all tokens micro-tokens, as bigint, so
 * nothing rounds. The app never stores what a person paid, so this is the only source of a cost.
 *
 * Per outcome, `cost` is: buys (USDC paid + fee) minus sells (USDC received after the fee). A set
 * (`mint_set`, `merge_set`) moves one token of each outcome; its USDC and fee are split into three
 * equal parts, with the odd micro-units going to the first outcomes, so the parts always add up
 * to the exact total.
 */

const MICRO_DIGITS = 6;

/** "12.5" as 12_500_000n. Null for anything that is not a plain non-negative decimal. */
export function parseMicro(decimal: string): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(decimal.trim());
  if (!match) return null;
  const whole = match[1] ?? "0";
  const fraction = match[2] ?? "";
  // More than 6 decimals cannot be a USDC or token amount; refuse instead of rounding.
  if (fraction.length > MICRO_DIGITS && /[1-9]/.test(fraction.slice(MICRO_DIGITS))) return null;
  return BigInt(whole + fraction.slice(0, MICRO_DIGITS).padEnd(MICRO_DIGITS, "0"));
}

export interface OutcomeBasis {
  /** USDC paid net of sales, micro. Can be negative if the wallet sold for more than it paid. */
  cost: bigint;
  /** Tokens the trades add up to, micro. */
  tokens: bigint;
}

export type Basis = Record<Outcome, OutcomeBasis>;

const outcomeFromTrade = { MISS: "miss", HOLD: "hold", FAKE: "fake" } as const;

/** Splits `total` into three parts that add up to it, the larger parts first. */
function splitThree(total: bigint): [bigint, bigint, bigint] {
  const negative = total < 0n;
  const abs = negative ? -total : total;
  const base = abs / 3n;
  const rest = abs % 3n;
  const parts = [base + (rest > 0n ? 1n : 0n), base + (rest > 1n ? 1n : 0n), base] as const;
  const sign = negative ? -1n : 1n;
  return [parts[0] * sign, parts[1] * sign, parts[2] * sign];
}

/**
 * The wallet's cost and token count per outcome, or null when a trade of its own cannot be read
 * (so no PnL is better than a wrong one). Trades of other wallets are ignored.
 */
export function costBasis(trades: readonly Trade[], wallet: string): Basis | null {
  const basis: Basis = {
    miss: { cost: 0n, tokens: 0n },
    hold: { cost: 0n, tokens: 0n },
    fake: { cost: 0n, tokens: 0n },
  };
  for (const trade of trades) {
    if (trade.wallet !== wallet) continue;
    const usdc = parseMicro(trade.usdc);
    const fee = parseMicro(trade.fee);
    const tokens = parseMicro(trade.tokens);
    if (usdc === null || fee === null || tokens === null) return null;

    if (trade.kind === "buy" || trade.kind === "sell") {
      if (trade.outcome === null) return null;
      const entry = basis[outcomeFromTrade[trade.outcome]];
      if (trade.kind === "buy") {
        entry.cost += usdc + fee;
        entry.tokens += tokens;
      } else {
        entry.cost -= usdc - fee;
        entry.tokens -= tokens;
      }
    } else {
      const total = trade.kind === "mint_set" ? usdc + fee : -(usdc - fee);
      const sign = trade.kind === "mint_set" ? 1n : -1n;
      const parts = splitThree(total);
      outcomeOrder.forEach((outcome, i) => {
        const entry = basis[outcome];
        entry.cost += parts[i] ?? 0n;
        entry.tokens += sign * tokens;
      });
    }
  }
  return basis;
}

export interface Pnl {
  /** Value now (or the payout) minus the net cost, micro-USDC. */
  amount: bigint;
  /** Net cost, micro-USDC. The percentage's base. */
  cost: bigint;
}

/**
 * PnL of one held outcome, or null when it cannot be exact. It needs the trades to add up to the
 * tokens on chain: if they do not, the history is incomplete (the API lists only the newest
 * trades of a market) or tokens moved by a plain transfer, and any number would be a guess.
 */
export function positionPnl(
  basis: Basis | null,
  outcome: Outcome,
  held: bigint,
  value: bigint,
): Pnl | null {
  if (!basis) return null;
  const entry = basis[outcome];
  if (entry.tokens !== held) return null;
  return { amount: value - entry.cost, cost: entry.cost };
}

/** "+$1.20", "−$0.40", "$0.00". The sign is a plus or a real minus sign, never colour alone. */
export function formatSignedUsdc(micro: bigint): string {
  if (micro === 0n) return `$${formatMicro(0n)}`;
  return `${micro > 0n ? "+" : "−"}$${formatMicro(micro > 0n ? micro : -micro)}`;
}

/** The PnL as a share of the cost, one decimal, rounded toward zero: "+12.5%". Null with no cost. */
export function formatPnlPercent({ amount, cost }: Pnl): string | null {
  if (cost <= 0n) return null;
  const tenths = (amount * 1000n) / cost;
  if (tenths === 0n) return "0.0%";
  const abs = tenths < 0n ? -tenths : tenths;
  return `${tenths > 0n ? "+" : "−"}${abs / 10n}.${abs % 10n}%`;
}

/** The value of `shares` micro-tokens at `price` (a decimal string, 0 to 1), rounded down. */
export function valueAtPrice(shares: bigint, price: string): bigint | null {
  const nano = parseDecimalScaled(price, 9);
  return nano === null ? null : (shares * nano) / 1_000_000_000n;
}

/** "0.4237" as 423_700_000n at 9 digits, cutting any digits beyond. Null if not a decimal. */
function parseDecimalScaled(decimal: string, digits: number): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(decimal.trim());
  if (!match) return null;
  const fraction = (match[2] ?? "").slice(0, digits).padEnd(digits, "0");
  return BigInt((match[1] ?? "0") + fraction);
}
