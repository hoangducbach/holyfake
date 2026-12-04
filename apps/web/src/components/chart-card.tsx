"use client";

import { Card, EmptyState, Skeleton } from "@heroui/react";
import { ChartNoAxesCombined } from "lucide-react";
import { labels } from "@/data/labels";
import type { Candle, Market } from "@/data/types";
import { formatChange, formatTokenPrice } from "@/lib/format";
import { Attribution } from "./attribution";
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

const chartHeight = "h-72 sm:h-96";

/** `candles` is undefined while loading and empty or null when there are none to draw. */
export function ChartCard({
  market,
  candles,
}: {
  market: Market;
  candles: Candle[] | null | undefined;
}) {
  const clock = useClock();
  const loading = candles === undefined;
  const drawn = candles && candles.length > 0 ? candles : null;
  const last = drawn?.[drawn.length - 1];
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
          {market.lastPrice === null ? labels.market.noPrice : formatTokenPrice(market.lastPrice)}
        </span>
      </Card.Header>
      <Card.Content className="gap-4">
        {drawn ? (
          <CandleChart
            candles={drawn}
            k={market.k}
            label={labels.chart.region(market.token.symbol)}
            openLabel={labels.chart.openLine}
            p0={market.p0}
            targetLabel={labels.chart.targetLine}
          />
        ) : loading ? (
          <div aria-busy="true" className={chartHeight}>
            <span className="sr-only" role="status">
              {labels.chart.loading}
            </span>
            <Skeleton className="size-full rounded-lg" />
          </div>
        ) : (
          <EmptyState
            className={`flex ${chartHeight} flex-col items-center justify-center gap-3 px-6 text-center`}
          >
            <ChartNoAxesCombined aria-hidden className="size-8 text-muted" />
            <p className="text-base text-muted">{labels.chart.unavailable}</p>
          </EmptyState>
        )}
        {drawn ? <p className="text-sm tabular-nums">{summary}</p> : null}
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
        <Attribution />
      </Card.Footer>
    </Card>
  );
}
