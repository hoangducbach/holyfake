import { type Trade, type TradeEnd, type TradeKind, tradeEventSchemas } from "@holyfake/core";
import type { Outcome, Pick } from "@/data/types";
import { formatTokenCount, formatUsdc } from "./format";
import { staggerDelay } from "./motion";

/**
 * The pure rules of a market's transactions: parsing the trade stream (`GET /markets/:id/trades/
 * stream`), merging live trades into the list, and turning a trade into what a row shows. The
 * hook in use-trades.ts only wires an EventSource to these.
 */

/** The list never shows more than this many trades. */
export const MAX_TRADES = 50;

/** More new trades than this in one batch arrive calmly: a fade, not a flash for each. */
export const CALM_BATCH = 3;

/** At most this often does a burst of trades reach React. */
export const TRADES_RENDER_MS = 400;

export const tradeKey = (trade: { signature: string; index: number }) =>
  `${trade.signature}:${trade.index}`;

const finite = (value: string) => value.trim() !== "" && Number.isFinite(Number(value));

/** The schemas accept any string for a decimal; a trade the page cannot show is dropped. */
export const isShowable = (trade: Trade) => finite(trade.tokens) && finite(trade.usdc);

export type TradeStreamEvent = { name: "trade"; data: Trade } | { name: "end"; data: TradeEnd };

/** Parses one SSE event at the boundary. Null for anything the contract does not describe. */
export function parseTradeEvent(name: string, raw: string): TradeStreamEvent | null {
  if (!Object.hasOwn(tradeEventSchemas, name)) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const key = name as keyof typeof tradeEventSchemas;
  const parsed = tradeEventSchemas[key].safeParse(json);
  if (!parsed.success) return null;
  const event = { name: key, data: parsed.data } as TradeStreamEvent;
  if (event.name === "trade" && !isShowable(event.data)) return null;
  return event;
}

/** A closed market has nothing more to stream; the other ends are the server's limits. */
export function afterTradeEnd(reason: TradeEnd["reason"]): "stop" | "reopen" {
  return reason === "market_closed" ? "stop" : "reopen";
}

/**
 * `base` (the fetched list) and `streamed` (live trades) as one list, newest first, each trade
 * once, cut to `cap`. Both inputs are newest first; on equal times the order they came in stays.
 */
export function mergeTrades(
  base: readonly Trade[],
  streamed: readonly Trade[],
  cap = MAX_TRADES,
): Trade[] {
  const seen = new Set<string>();
  const unique: Trade[] = [];
  for (const trade of [...streamed, ...base]) {
    const key = tradeKey(trade);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trade);
  }
  return unique.sort((a, b) => b.ts - a.ts).slice(0, cap);
}

/** How a live row enters: after `delay` seconds, and `calm` when many arrived together. */
export type Fresh = { delay: number; calm: boolean };

export type Feed = {
  /** Trades that arrived on the stream, newest first, capped. */
  streamed: Trade[];
  /** Entry of the live trades still in `streamed`, by trade key. */
  fresh: Record<string, Fresh>;
  /** Counts the batches received. 0 until the first. */
  seq: number;
  /** The latest batch, newest first. */
  last: Trade[];
};

export const emptyFeed: Feed = { streamed: [], fresh: {}, seq: 0, last: [] };

/** Adds a batch of live trades (oldest first, as the stream sends them). The same feed when none is new. */
export function receive(feed: Feed, batch: readonly Trade[], cap = MAX_TRADES): Feed {
  const known = new Set(feed.streamed.map(tradeKey));
  const incoming: Trade[] = [];
  for (const trade of batch) {
    const key = tradeKey(trade);
    if (known.has(key)) continue;
    known.add(key);
    incoming.unshift(trade);
  }
  if (incoming.length === 0) return feed;

  const streamed = mergeTrades(feed.streamed, incoming, cap);
  const calm = incoming.length > CALM_BATCH;
  const kept = new Set(streamed.map(tradeKey));
  const fresh: Record<string, Fresh> = {};
  for (const [key, entry] of Object.entries(feed.fresh)) if (kept.has(key)) fresh[key] = entry;
  incoming.forEach((trade, i) => {
    fresh[tradeKey(trade)] = { delay: staggerDelay(i), calm };
  });
  return { streamed, fresh, seq: feed.seq + 1, last: incoming };
}

const outcomeOf = { MISS: "miss", HOLD: "hold", FAKE: "fake" } as const satisfies Record<
  NonNullable<Trade["outcome"]>,
  Outcome
>;

export type TradeRow = {
  /** `signature:index`, unique in a list. */
  id: string;
  ts: number;
  wallet: string;
  mine: boolean;
  kind: TradeKind;
  /** Null for a set, which has one token of each outcome. */
  outcome: Outcome | null;
  /** The outcome's colour; a set (or a trade without an outcome) takes Pumped's. */
  tone: Pick;
  tokens: string;
  amount: string;
  fresh: Fresh | null;
};

export function toRow(trade: Trade, me: string | null, fresh: Record<string, Fresh>): TradeRow {
  const id = tradeKey(trade);
  const isSet = trade.kind === "mint_set" || trade.kind === "merge_set";
  const outcome = isSet || trade.outcome === null ? null : outcomeOf[trade.outcome];
  return {
    id,
    ts: trade.ts,
    wallet: trade.wallet,
    mine: me !== null && trade.wallet === me,
    kind: trade.kind,
    outcome,
    tone: outcome ?? "touch",
    tokens: formatTokenCount(trade.tokens),
    amount: formatUsdc(trade.usdc),
    fresh: fresh[id] ?? null,
  };
}
