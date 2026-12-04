"use client";

import {
  type AutoscaleInfo,
  CandlestickSeries,
  ColorType,
  createChart,
  LineStyle,
  type UTCTimestamp,
} from "lightweight-charts";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import type { Candle } from "@/data/types";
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
  const { resolvedTheme } = useTheme();

  // The chart is rebuilt when the data or the theme changes; colours are read from the theme's
  // CSS variables at that moment, so both themes work without a second palette.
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
    const bars = candles.flatMap((x, i) => {
      const prev = candles[i - 1];
      const empty = [];
      for (let t = (prev?.t ?? x.t) + 60; t < x.t; t += 60) empty.push({ time: t as UTCTimestamp });
      const bar = {
        time: x.t as UTCTimestamp,
        open: Number(x.o),
        high: Number(x.h),
        low: Number(x.l),
        close: Number(x.c),
      };
      return [...empty, bar];
    });
    s.setData(bars);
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
    return () => c.remove();
  }, [resolvedTheme, candles, k, p0, targetLabel, openLabel]);

  return <div ref={container} aria-label={label} className="h-72 w-full sm:h-96" role="img" />;
}
