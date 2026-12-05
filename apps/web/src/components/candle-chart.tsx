"use client";

import {
  type AutoscaleInfo,
  CandlestickSeries,
  ColorType,
  createChart,
  type ISeriesApi,
  LineStyle,
} from "lightweight-charts";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import type { Candle } from "@/data/types";
import { type Bar, planChartUpdate, toBars } from "@/lib/chart-bars";
import { formatClock, formatTokenPrice } from "@/lib/format";

type Props = {
  candles: Candle[];
  k: string;
  p0: string;
  label: string;
  targetLabel: string;
  openLabel: string;
};

/**
 * Reads a theme colour from its CSS variable and returns it as rgba(), which the chart's canvas
 * understands whatever colour space the theme uses (it uses oklch).
 */
function themeColor(name: string, alpha = 1): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || !value) return "rgba(128, 128, 128, 1)";
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function palette() {
  return {
    text: themeColor("--muted"),
    grid: themeColor("--separator"),
    border: themeColor("--border"),
    up: themeColor("--success"),
    down: themeColor("--danger"),
    target: themeColor("--warning"),
    open: themeColor("--muted"),
  };
}

export function CandleChart({ candles, k, p0, label, targetLabel, openLabel }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const drawn = useRef<Bar[] | null>(null);
  const latest = useRef(candles);
  latest.current = candles;
  const { resolvedTheme } = useTheme();

  // The chart is built once per theme and target; colours are read from the theme's CSS variables
  // at that moment, so both themes work without a second palette. New candles do not rebuild it.
  useEffect(() => {
    const el = container.current;
    if (!el || !resolvedTheme) return;
    const p = palette();
    const c = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, fontSize: 12 },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.1 } },
      // Axis and crosshair both on the reader's own clock, like every other time on the page.
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: number) => formatClock(time),
      },
      crosshair: { mode: 0 },
      localization: { timeFormatter: (time: number) => formatClock(time) },
      handleScroll: false,
      handleScale: false,
    });
    const s = c.addSeries(CandlestickSeries, {
      priceFormat: {
        type: "custom",
        formatter: (price: number) => formatTokenPrice(price),
        // The chart needs a power of ten: four significant digits below the opening price.
        minMove: Number(`1e${Math.floor(Math.log10(Number(p0))) - 3}`),
      },
      // Keep the target and the opening price in view even when the price never got near them.
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original();
        if (!info?.priceRange) return info;
        return {
          ...info,
          priceRange: {
            minValue: Math.min(info.priceRange.minValue, Number(p0)),
            maxValue: Math.max(info.priceRange.maxValue, Number(k)),
          },
        };
      },
    });
    // Missing minutes become empty slots, so a gap in the data shows as a gap on the chart.
    const bars = toBars(latest.current);
    s.setData(bars);
    series.current = s;
    drawn.current = bars;
    c.timeScale().fitContent();
    c.applyOptions({
      layout: { textColor: p.text, fontFamily: getComputedStyle(document.body).fontFamily },
      grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
    });
    // Up candles are hollow (outline only); down candles are filled. Shape, not only colour.
    s.applyOptions({
      upColor: "rgba(0, 0, 0, 0)",
      borderUpColor: p.up,
      wickUpColor: p.up,
      downColor: p.down,
      borderDownColor: p.down,
      wickDownColor: p.down,
    });
    s.createPriceLine({
      price: Number(k),
      color: p.target,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: targetLabel,
    });
    s.createPriceLine({
      price: Number(p0),
      color: p.open,
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      axisLabelVisible: true,
      title: openLabel,
    });
    return () => {
      series.current = null;
      drawn.current = null;
      c.remove();
    };
  }, [resolvedTheme, k, p0, targetLabel, openLabel]);

  // A streamed tick moves the last candle with `update`, so the chart and its view stay as they
  // are. Only a correction to an older minute needs `setData`, which keeps the visible range too.
  useEffect(() => {
    const s = series.current;
    if (!s) return;
    const next = toBars(candles);
    const plan = planChartUpdate(drawn.current, next);
    if (plan.kind === "set") s.setData(plan.bars);
    else for (const bar of plan.bars) s.update(bar);
    drawn.current = next;
  }, [candles]);

  return <div ref={container} aria-label={label} className="h-72 w-full sm:h-96" role="img" />;
}
