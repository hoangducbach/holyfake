"use client";

import { Card, Link } from "@heroui/react";
import { labels } from "@/data/labels";
import type { Candle, Market } from "@/data/types";
import { formatChange, formatTokenPrice } from "@/lib/format";
import { CandleChart } from "./candle-chart";
import { useClock } from "./time";

function LegendItem({ swatch, text }: { swatch: string; text: string }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={swatch} />
      <span>{text}</span>
    </li>
  );
}

export function ChartCard({ market, candles }: { market: Market; candles: Candle[] }) {
  const clock = useClock();
  const last = candles[candles.length - 1];
  const summary = last
    ? labels.chart.latest(
        clock(last.t),
        formatTokenPrice(last.o),
        formatTokenPrice(last.c),
        formatChange(Number(last.c) / Number(last.o) - 1),
      )
    : labels.chart.noCandles;

  return (
    <Card className="gap-4">
      <Card.Header className="flex-row flex-wrap items-baseline justify-between gap-2">
        <Card.Title className="text-lg font-medium">{labels.chart.title}</Card.Title>
        <span className="text-2xl font-semibold tabular-nums">
          {formatTokenPrice(market.lastPrice)}
        </span>
      </Card.Header>
      <Card.Content className="gap-4">
        <CandleChart
          candles={candles}
          k={market.k}
          label={labels.chart.region(market.token.symbol)}
          openLabel={labels.chart.openLine}
          p0={market.p0}
          targetLabel={labels.chart.targetLine}
        />
        <p className="text-sm tabular-nums">{summary}</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
          <LegendItem
            swatch="w-6 border-t-2 border-dashed border-warning"
            text={labels.chart.targetLine}
          />
          <LegendItem
            swatch="w-6 border-t-2 border-dotted border-muted"
            text={labels.chart.openLine}
          />
          <LegendItem swatch="h-3 w-2 border-2 border-success" text={labels.chart.legendUp} />
          <LegendItem swatch="h-3 w-2 bg-danger" text={labels.chart.legendDown} />
        </ul>
      </Card.Content>
      <Card.Footer>
        <Link
          className="text-sm"
          href={labels.attribution.href}
          rel="noopener noreferrer"
          target="_blank"
        >
          {labels.attribution.text}
          <Link.Icon aria-hidden />
        </Link>
      </Card.Footer>
    </Card>
  );
}
