import { Card, linkVariants } from "@heroui/react";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { BuyPanel } from "@/components/buy-panel";
import { ChartCard } from "@/components/chart-card";
import { InfoTip } from "@/components/info-tip";
import { TargetChip, TokenAvatar } from "@/components/market-bits";
import { DumpChance, PriceList } from "@/components/market-card";
import { ResultCard } from "@/components/result-card";
import { StatePanel } from "@/components/state-panel";
import { labels } from "@/data/labels";
import { getMarket, listPositions, mockConfig, mockNow } from "@/data/mock";
import { formatTokenPrice } from "@/lib/format";
import { targetParts } from "@/lib/market";
import { positionStatus } from "@/lib/positions";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const built = getMarket(id, mockNow());
  return { title: built ? `${built.market.token.symbol} · ${labels.appName}` : labels.appName };
}

export default async function MarketPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  // `?wallet=demo` previews the dialog as it looks with a wallet connected.
  const walletConnected = (await searchParams).wallet === "demo";
  const now = mockNow();
  const built = getMarket(id, now);
  if (!built) notFound();
  const { market, candles } = built;
  const { kLevel, duration } = targetParts(market);

  const held = listPositions(now).find((r) => r.market.id === market.id);
  const holding = held
    ? { position: held.position, status: positionStatus(held.position, held.market) }
    : null;

  return (
    <div className="flex flex-col gap-8">
      <NextLink className={`${linkVariants().base()} w-fit text-sm`} href="/">
        <ArrowLeft aria-hidden className="size-4" />
        {labels.market.allMarkets}
      </NextLink>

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
                liquidityB={market.liquidityB}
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
