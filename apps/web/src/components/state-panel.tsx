"use client";

import { Alert, Card } from "@heroui/react";
import type { ReactNode } from "react";
import { labels } from "@/data/labels";
import type { Market } from "@/data/types";
import { formatTokenPrice } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { StateChip, TouchedChip } from "./market-bits";
import { OutcomeChip } from "./outcome";
import { StaleNote, TimeLeftBar, useClock } from "./time";

function Stat({ label, value, extra }: { label: string; value: string; extra?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2">
        <span className="text-xl font-semibold tabular-nums">{value}</span>
        {extra}
      </dd>
    </div>
  );
}

/** The top of a market page. One panel, whose content follows the market's lifecycle. */
export function StatePanel({ market }: { market: Market }) {
  const clock = useClock();
  const now = useNow();

  switch (market.state) {
    case "open": {
      const closed = now !== null && now >= market.closeTs;
      return (
        <Card>
          <Card.Content className="gap-6">
            <div className="flex flex-wrap items-center gap-2">
              {/* One live region: it changes only when the state does, never on each tick. */}
              <span className="flex flex-wrap items-center gap-2" role="status">
                <StateChip state="open" />
                {market.touchedAt !== null ? <TouchedChip /> : null}
              </span>
              <span className="text-sm text-muted">
                {market.touchedAt !== null
                  ? labels.market.touchedAt(clock(market.touchedAt))
                  : labels.market.notTouched}
              </span>
            </div>
            {closed ? (
              <p className="text-lg">{labels.statePanel.waitingForResult}</p>
            ) : (
              <TimeLeftBar
                from={market.openTs}
                label={labels.market.closesIn}
                size="md"
                to={market.closeTs}
              />
            )}
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat
                extra={<StaleNote updatedAt={market.priceUpdatedAt} />}
                label={labels.market.priceNow}
                value={
                  market.lastPrice === null
                    ? labels.market.noPrice
                    : formatTokenPrice(market.lastPrice)
                }
              />
              <Stat label={labels.market.targetPrice} value={formatTokenPrice(market.k)} />
              <Stat label={labels.market.openingPrice} value={formatTokenPrice(market.p0)} />
              <Stat label={labels.market.deadline} value={clock(market.closeTs)} />
            </dl>
          </Card.Content>
        </Card>
      );
    }
    case "closed":
      return (
        <Card>
          <Card.Content className="gap-4">
            <div className="flex flex-wrap items-center gap-2" role="status">
              <StateChip state="closed" />
            </div>
            <p className="text-lg">{labels.statePanel.waitingForResult}</p>
          </Card.Content>
        </Card>
      );
    case "proposed":
      return (
        <Card>
          <Card.Content className="gap-4">
            <div className="flex flex-wrap items-center gap-2" role="status">
              <StateChip state="proposed" />
              <OutcomeChip pick={market.settlement.outcome} size="lg" />
            </div>
            <p className="text-lg">
              {labels.statePanel.proposedBody(clock(market.settlement.claimsOpenTs))}
            </p>
            <TimeLeftBar
              from={market.settlement.proposedAt}
              label={labels.statePanel.claimsOpenIn}
              size="md"
              to={market.settlement.claimsOpenTs}
            />
          </Card.Content>
        </Card>
      );
    case "finalized":
      return (
        <Card>
          <Card.Content className="gap-4">
            <div className="flex flex-wrap items-center gap-2" role="status">
              <StateChip state="finalized" />
              <OutcomeChip pick={market.settlement.outcome} size="lg" />
            </div>
            <p className="text-lg">{labels.statePanel.finalBody}</p>
          </Card.Content>
        </Card>
      );
    case "under_review":
      return (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{labels.statePanel.reviewTitle}</Alert.Title>
            <Alert.Description>{labels.statePanel.reviewBody[market.reason]}</Alert.Description>
          </Alert.Content>
        </Alert>
      );
    case "voided":
      return (
        <Alert status="default">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{labels.statePanel.voidedTitle}</Alert.Title>
            <Alert.Description>{labels.statePanel.voidedBody}</Alert.Description>
          </Alert.Content>
        </Alert>
      );
  }
}
