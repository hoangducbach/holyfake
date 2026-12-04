import { createHash } from "node:crypto";
import { type Candle, D, exact, selectCandles } from "./candle";
import type { Outcome } from "./settle";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type ProofInput = {
  market: Json;
  source: Json;
  pool: string;
  openTs: number;
  closeTs: number;
  p0: string;
  k: string;
  candles: Candle[];
  s: string;
  touched: boolean;
  held: boolean;
  outcome: Outcome;
};

/** Canonical form: object keys sorted by UTF-16 code unit, numbers become strings, no whitespace. */
function canonical(value: Json): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return JSON.stringify(String(value));
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(value[key] as Json)}`);
  return `{${entries.join(",")}}`;
}

const decimal = (s: string) => exact(new D(s));

export function buildProof(input: ProofInput): { json: string; sha256: string } {
  const candles = selectCandles(input.candles, input.openTs, input.closeTs).map((c) => ({
    t: c.t,
    o: decimal(c.o),
    h: decimal(c.h),
    l: decimal(c.l),
    c: decimal(c.c),
    v: decimal(c.v),
  }));
  const json = canonical({
    market: input.market,
    source: input.source,
    pool: input.pool,
    open_ts: input.openTs,
    close_ts: input.closeTs,
    p0: decimal(input.p0),
    k: decimal(input.k),
    candles,
    s: decimal(input.s),
    touched: input.touched,
    held: input.held,
    outcome: input.outcome,
  });
  return { json, sha256: createHash("sha256").update(json, "utf8").digest("hex") };
}
