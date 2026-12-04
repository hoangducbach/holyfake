"use client";

import { Card, linkVariants } from "@heroui/react";
import { ArrowLeft } from "lucide-react";
import NextLink from "next/link";
import type { ReactNode } from "react";
import { labels } from "@/data/labels";
import { mockConfig } from "@/data/mock";
import type { Candle, Market, Position } from "@/data/types";
import { formatTokenPrice } from "@/lib/format";
import { targetParts } from "@/lib/market";
import type { PositionStatus } from "@/lib/positions";
import { BuyPanel } from "./buy-panel";
import { ChartCard } from "./chart-card";
import { InfoTip } from "./info-tip";
import { TargetChip, TokenAvatar } from "./market-bits";
import { DumpChance, PriceList } from "./market-card";
import { ResultCard } from "./result-card";
import { StatePanel } from "./state-panel";

/** One market page layout for every state. The chart area follows `candles`: undefined while loading. */
export function MarketDetail({
  market,
  candles,
  holding,
  walletConnected,
  notice,
}: {
  market: Market;
  candles: Candle[] | null | undefined;
  holding: { position: Position; status: PositionStatus } | null;
  walletConnected: boolean;
  notice?: ReactNode;
}) {
  const { kLevel, duration } = targetParts(market);
  return (
    <div className="flex flex-col gap-8">
      <NextLink className={`${linkVariants().base()} w-fit text-sm`} href="/">
        <ArrowLeft aria-hidden className="size-4" />
        {labels.market.allMarkets}
      </NextLink>

      {notice}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <TokenAvatar size="lg" token={market.token} />
          <div className="flex min-w-0 flex-col">
            <h1 className="text-2xl font-semibold">{market.token.symbol}</h1>
            <p className="text-sm text-muted">{market.token.name}</p>
          </div>
          <TargetChip market={market} />
        </div>
        <p className="text-muted">
          {labels.market.question(
            market.token.symbol,
            formatTokenPrice(market.k),
            kLevel,
            duration,
          )}
        </p>
      </div>

      <StatePanel market={market} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:order-last">
          {market.state === "open" ? (
            <>
              <Card>
                <Card.Content className="flex-row items-start justify-between gap-2">
                  <DumpChance market={market} size="lg" />
                  <InfoTip label={labels.market.aboutDumpChance}>
                    {labels.market.dumpChanceHelp}
                  </InfoTip>
                </Card.Content>
              </Card>
              <BuyPanel
                feeBps={mockConfig.feeBps}
                liquidityB={mockConfig.liquidityB}
                maxTradeUsdc={mockConfig.maxTradeUsdc}
                prices={market.prices}
                walletConnected={walletConnected}
              />
            </>
          ) : (
            <>
              <ResultCard holding={holding} market={market} />
              <Card>
                <Card.Header>
                  <Card.Title className="text-lg font-medium">
                    {labels.market.closingPrices}
                  </Card.Title>
                </Card.Header>
                <Card.Content>
                  <PriceList
                    prices={market.state === "voided" ? market.closingPrices : market.prices}
                  />
                </Card.Content>
              </Card>
            </>
          )}
        </div>
        <div className="lg:col-span-2">
          <ChartCard candles={candles} market={market} />
        </div>
      </div>
    </div>
  );
}
