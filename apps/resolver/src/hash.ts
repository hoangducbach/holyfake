import { createHash } from "node:crypto";
import type { Candle } from "@holyfake/core";

/** sha256 of the candles sorted by time, serialised with fixed key order and no whitespace. */
export function hashCandles(candles: Candle[]): string {
  const canonical = [...candles]
    .sort((a, b) => a.t - b.t)
    .map(({ t, o, h, l, c, v }) => ({ t, o, h, l, c, v }));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
