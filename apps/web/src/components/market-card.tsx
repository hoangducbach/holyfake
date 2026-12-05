import { Card } from "@heroui/react";
import NextLink from "next/link";
import { labels } from "@/data/labels";
import type { Market, OutcomePrices } from "@/data/types";
import { formatPercent, formatPrice } from "@/lib/format";
import { pickOrder, pickPrice, resultOutcome, targetParts } from "@/lib/market";
import { StateChip, TargetChip, TokenAvatar, TouchedChip } from "./market-bits";
import { LiveValue } from "./motion";
import { OutcomeIcon, outcomeStyle } from "./outcome";
import { OutcomeResult } from "./outcome-result";
import { StaleNote, TimeLeftBar } from "./time";
import { appHref } from "@/lib/routes";

/** The four prices in a 2x2 grid. Space is tight, so the numbers drop the unit and one line names it. */
export function PriceList({ prices }: { prices: OutcomePrices }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">{labels.market.pricesUnit}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {pickOrder.map((pick) => (
          <div key={pick} className="flex flex-col">
            <dt className="flex items-center gap-1 text-sm text-muted">
              <OutcomeIcon pick={pick} />
              {labels.outcome.name(pick)}
            </dt>
            <dd className="text-lg font-semibold tabular-nums">
              <LiveValue
                text={formatPrice(pickPrice(prices, pick))}
                value={pickPrice(prices, pick)}
              />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function DumpChance({ market, size = "md" }: { market: Market; size?: "md" | "lg" }) {
  return (
    <p className="flex flex-col">
      {/* Up is red: a higher dump chance leans towards Fake pump. */}
      <LiveValue
        className={`self-start font-semibold tabular-nums ${size === "lg" ? "text-5xl" : "text-4xl"}`}
        text={market.dumpChance === null ? "—" : formatPercent(market.dumpChance)}
        tone="inverse"
        value={market.dumpChance === null ? null : Number(market.dumpChance)}
      />
      <span className="text-sm text-muted">{labels.market.dumpChanceSuffix}</span>
    </p>
  );
}

function ClosedHero({ market }: { market: Market }) {
  const outcome = resultOutcome(market);
  return (
    <div className="flex min-h-18 flex-col items-start justify-center gap-2">
      {outcome ? <OutcomeResult pick={outcome} /> : <StateChip state={market.state} />}
    </div>
  );
}

export function MarketCard({ market }: { market: Market }) {
  const { kLevel, duration } = targetParts(market);
  const open = market.state === "open";
  const final = market.state === "finalized" ? outcomeStyle[market.settlement.outcome].tint : "";
  return (
    // Hover is pointer-only (Tailwind's hover needs a hovering device). The press scale is the
    // card's own feedback, since the link inside it is not a HeroUI button.
    <Card
      className={`relative h-full gap-4 transition-[background-color,scale] duration-150 ease-out hover:bg-surface-secondary active:scale-[0.99] motion-reduce:active:scale-100 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${final ? `border ${final}` : ""}`}
    >
      <Card.Header className="flex-row items-center gap-3">
        <TokenAvatar token={market.token} />
        <div className="min-w-0 flex-1">
          <Card.Title className="text-lg font-medium">
            <NextLink
              aria-label={labels.market.openMarket(
                market.token.symbol,
                labels.market.target(kLevel, duration),
              )}
              className="after:absolute after:inset-0 focus-visible:outline-none"
              href={appHref(`/markets/${market.id}`)}
            >
              {market.token.symbol}
            </NextLink>
          </Card.Title>
          <Card.Description className="truncate">{market.token.name}</Card.Description>
        </div>
        <TargetChip market={market} size="sm" />
      </Card.Header>
      <Card.Content className="gap-4">
        {open ? <DumpChance market={market} /> : <ClosedHero market={market} />}
        <PriceList prices={market.prices} />
      </Card.Content>
      <Card.Footer className="flex-col items-stretch gap-3">
        {open ? (
          <TimeLeftBar from={market.openTs} label={labels.market.closesIn} to={market.closeTs} />
        ) : null}
        <div className="flex min-h-7 flex-wrap items-center gap-2">
          {open ? null : <StateChip size="sm" state={market.state} />}
          <TouchedChip size="sm" touched={market.touchedAt !== null} />
          {open ? <StaleNote updatedAt={market.priceUpdatedAt} /> : null}
        </div>
      </Card.Footer>
    </Card>
  );
}
