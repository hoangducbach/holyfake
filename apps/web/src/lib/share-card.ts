import { z } from "zod";

/**
 * What the share-card image shows. The page that has the numbers puts them in the image URL, so
 * the image route needs no data of its own. Every field is checked: the route renders only a
 * short symbol and plain numbers.
 */
export interface ShareCard {
  symbol: string;
  kBps: number;
  durationSec: number;
  /** The market's Fake pump price at close, 0 to 1. */
  odds: number;
  /** Micro-USDC won. */
  won: bigint;
}

const schema = z.object({
  s: z.string().regex(/^[\w$.\- ]{1,16}$/),
  k: z.coerce.number().int().positive().max(100_000),
  d: z.coerce.number().int().positive().max(86_400),
  o: z.coerce.number().min(0).max(1),
  w: z.string().regex(/^\d{1,15}$/),
});

export function shareCardQuery(card: ShareCard): string {
  return new URLSearchParams({
    s: card.symbol,
    k: String(card.kBps),
    d: String(card.durationSec),
    o: String(card.odds),
    w: card.won.toString(),
  }).toString();
}

export function parseShareCard(params: URLSearchParams): ShareCard | null {
  const parsed = schema.safeParse(Object.fromEntries(params));
  if (!parsed.success) return null;
  const { s, k, d, o, w } = parsed.data;
  return { symbol: s, kBps: k, durationSec: d, odds: o, won: BigInt(w) };
}
