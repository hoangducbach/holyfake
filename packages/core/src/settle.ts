import { type Candle, D, selectCandles } from "./candle";
import { longestGapMinutes } from "./candle-gaps";
import { vwap } from "./price";

export type Outcome = "MISS" | "HOLD" | "FAKE";
export type SettleResult =
  | {
      status: "resolved";
      outcome: Outcome;
      settlePrice: string;
      touched: boolean;
      held: boolean;
      touchedAt: number | null;
    }
  | {
      status: "review";
      reason: "candle_gap" | "settle_price_unavailable";
      longestGapMinutes: number;
    };
export type SettleRules = {
  reviewGapMinutes: number;
  settlePriceWindowMinutes: number;
  settlePriceMinCandles: number;
};

function firstTouchIn(period: Candle[], k: string): number | null {
  const level = new D(k);
  return period.find((candle) => new D(candle.c).gte(level))?.t ?? null;
}

/** Open time of the first candle in [openTs, closeTs) whose close is at or above K. High is never used. */
export function firstTouch(
  candles: Candle[],
  openTs: number,
  closeTs: number,
  k: string,
): number | null {
  return firstTouchIn(selectCandles(candles, openTs, closeTs), k);
}

export function settle(input: {
  candles: Candle[];
  openTs: number;
  closeTs: number;
  k: string;
  rules: SettleRules;
}): SettleResult {
  const { openTs, closeTs, k, rules } = input;
  const period = selectCandles(input.candles, openTs, closeTs);

  const gap = longestGapMinutes(
    period.map((candle) => candle.t),
    openTs,
    closeTs,
  );
  if (gap >= rules.reviewGapMinutes) {
    return { status: "review", reason: "candle_gap", longestGapMinutes: gap };
  }

  const window = selectCandles(period, closeTs - rules.settlePriceWindowMinutes * 60, closeTs);
  const settlePrice = window.length < rules.settlePriceMinCandles ? null : vwap(window);
  if (settlePrice === null) {
    return { status: "review", reason: "settle_price_unavailable", longestGapMinutes: gap };
  }

  const touchedAt = firstTouchIn(period, k);
  const held = new D(settlePrice).gte(new D(k));
  const touched = touchedAt !== null || held;
  const outcome: Outcome = !touched ? "MISS" : held ? "HOLD" : "FAKE";
  return { status: "resolved", outcome, settlePrice, touched, held, touchedAt };
}
