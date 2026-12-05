import { fromUsdc, generated } from "@holyfake/client";
import type { Trade, TradeKind } from "@holyfake/core";

/** One `Traded` event of a transaction, as stored: amounts are the event's micro-unit integers. */
export interface TradeEvent {
  /** Position among the program's `Traded` events in the transaction, from 0. */
  index: number;
  market: string;
  wallet: string;
  kind: TradeKind;
  outcome: Trade["outcome"];
  tokensMicro: bigint;
  usdcMicro: bigint;
  feeMicro: bigint;
}

const OUTCOMES = ["MISS", "HOLD", "FAKE"] as const;
const INVOKE = /^Program (\S+) invoke \[\d+\]$/;
const EXIT = /^Program (\S+) (?:success|failed)/;
const DATA = "Program data: ";

/**
 * The `Traded` events in a transaction's log lines. Anchor's emit! writes each as
 * `Program data: <base64>` (8-byte discriminator first). Only data written while `programId` is
 * the running program counts: any other program could log the same bytes to fake a trade.
 */
export function tradedEventsFromLogs(logs: readonly string[], programId: string): TradeEvent[] {
  const stack: string[] = [];
  const events: TradeEvent[] = [];
  for (const line of logs) {
    const invoke = INVOKE.exec(line);
    if (invoke) {
      stack.push(invoke[1] as string);
      continue;
    }
    if (EXIT.test(line)) {
      stack.pop();
      continue;
    }
    if (!line.startsWith(DATA) || stack.at(-1) !== programId) continue;
    let event: ReturnType<typeof generated.parseTradedEvent>;
    try {
      event = generated.parseTradedEvent(Buffer.from(line.slice(DATA.length), "base64"));
    } catch {
      continue;
    }
    const { kind } = event;
    events.push({
      index: events.length,
      market: event.market,
      wallet: event.user,
      kind:
        kind.__kind === "Buy"
          ? "buy"
          : kind.__kind === "Sell"
            ? "sell"
            : kind.__kind === "MintSet"
              ? "mint_set"
              : "merge_set",
      outcome: "outcome" in kind ? OUTCOMES[kind.outcome] : null,
      tokensMicro: event.amount,
      usdcMicro: event.usdc,
      feeMicro: event.fee,
    });
  }
  return events;
}

/** A stored trade as the API serves it: micro units become exact decimal strings. */
export function toTrade(row: {
  signature: string;
  index: number;
  ts: number;
  wallet: string;
  kind: TradeKind;
  outcome: Trade["outcome"];
  tokensMicro: bigint | string;
  usdcMicro: bigint | string;
  feeMicro: bigint | string;
}): Trade {
  return {
    signature: row.signature,
    index: row.index,
    ts: row.ts,
    wallet: row.wallet,
    kind: row.kind,
    outcome: row.outcome,
    tokens: fromUsdc(BigInt(row.tokensMicro)),
    usdc: fromUsdc(BigInt(row.usdcMicro)),
    fee: fromUsdc(BigInt(row.feeMicro)),
  };
}
