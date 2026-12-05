import type { CandlestickData, UTCTimestamp, WhitespaceData } from "lightweight-charts";
import type { Candle } from "@/data/types";

export type Bar = CandlestickData<UTCTimestamp> | WhitespaceData<UTCTimestamp>;

/** Missing minutes become empty slots, so a gap in the data shows as a gap on the chart. */
export function toBars(candles: Candle[]): Bar[] {
  return candles.flatMap((x, i) => {
    const prev = candles[i - 1];
    const empty: Bar[] = [];
    for (let t = (prev?.t ?? x.t) + 60; t < x.t; t += 60) empty.push({ time: t as UTCTimestamp });
    const bar: Bar = {
      time: x.t as UTCTimestamp,
      open: Number(x.o),
      high: Number(x.h),
      low: Number(x.l),
      close: Number(x.c),
    };
    return [...empty, bar];
  });
}

export type ChartPlan = { kind: "set"; bars: Bar[] } | { kind: "update"; bars: Bar[] };

const same = (a: Bar, b: Bar) =>
  a.time === b.time &&
  ("open" in a
    ? "open" in b &&
      a.open === b.open &&
      a.high === b.high &&
      a.low === b.low &&
      a.close === b.close
    : !("open" in b));

/**
 * How to bring a drawn series to `next`. The chart's `update` can only change the last bar or add
 * newer ones, so it is used when everything before the last drawn bar is unchanged and `setData`
 * otherwise (a correction to an older minute). `update` keeps the scroll position and the series.
 */
export function planChartUpdate(prev: Bar[] | null, next: Bar[]): ChartPlan {
  if (!prev || prev.length === 0) return { kind: "set", bars: next };
  const last = prev.length - 1;
  if (next.length < prev.length) return { kind: "set", bars: next };
  for (let i = 0; i < last; i++) {
    const a = prev[i];
    const b = next[i];
    if (!a || !b || !same(a, b)) return { kind: "set", bars: next };
  }
  const prevLast = prev[last];
  const nextLast = next[last];
  if (!prevLast || !nextLast || prevLast.time !== nextLast.time) return { kind: "set", bars: next };
  const changed = same(prevLast, nextLast) ? next.slice(prev.length) : next.slice(last);
  return { kind: "update", bars: changed };
}
