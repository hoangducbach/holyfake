"use client";

import { Alert, Card, Chip } from "@heroui/react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { labels } from "@/data/labels";
import type { Market, Pick } from "@/data/types";
import { formatTokenPrice } from "@/lib/format";
import { duration, ease, spring } from "@/lib/motion";
import { useNow } from "@/lib/use-now";
import { StateChip, TouchedChip } from "./market-bits";
import { LiveValue, Swap } from "./motion";
import { OutcomeChip, OutcomeResult, outcomeStyle } from "./outcome";
import { StaleNote, TimeLeftBar, useClock } from "./time";

function Stat({
  label,
  value,
  extra,
  badge,
}: {
  label: string;
  value: ReactNode;
  extra?: ReactNode;
  /** Sits beside the label, in a row that is as tall as the badge, so it never shifts the value. */
  badge?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="flex min-h-6 items-center gap-2 text-sm text-muted">
        {label}
        {badge}
      </dt>
      <dd className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-semibold tabular-nums sm:text-xl">{value}</span>
        {extra}
      </dd>
    </div>
  );
}

/**
 * The result arriving: the outcome pops in (`Outcome`), then the lines under it follow (`Settles`).
 * Both sit inside a Swap, so a page that loads already settled shows them still.
 */
function Outcome({ pick }: { pick: Pick }) {
  return (
    <motion.span
      animate={{ opacity: 1, scale: 1 }}
      className="inline-flex"
      initial={{ opacity: 0, scale: 0.8 }}
      transition={spring.pop}
    >
      <OutcomeChip pick={pick} size="lg" />
    </motion.span>
  );
}

function Settles({ children }: { children: ReactNode }) {
  return (
    <motion.div
      animate={{ opacity: 1 }}
      className="flex flex-col gap-4"
      initial={{ opacity: 0 }}
      transition={{ delay: duration.fast, duration: duration.slow, ease: ease.out }}
    >
      {children}
    </motion.div>
  );
}

/** Says "Live" while the price streams. On polled prices it renders nothing. */
function LiveChip({ live }: { live: boolean }) {
  if (!live) return null;
  return (
    <Chip color="success" size="sm" variant="soft">
      <span aria-hidden className="size-1.5 rounded-full bg-success motion-safe:animate-pulse" />
      <Chip.Label className="[.light_&]:text-foreground">{labels.market.live}</Chip.Label>
    </Chip>
  );
}

function Panel({ market, live }: { market: Market; live: boolean }) {
  const clock = useClock();
  const now = useNow();

  switch (market.state) {
    case "open": {
      const closed = now !== null && now >= market.closeTs;
      const touched = market.touchedAt !== null;
      return (
        <Card>
          <Card.Content className="gap-4 sm:gap-6">
            <div className="flex flex-wrap items-center gap-2">
              {/* One live region: it changes only when the state does, never on each tick. */}
              <span className="flex flex-wrap items-center gap-2" role="status">
                <StateChip state="open" />
                <TouchedChip touched={touched} />
              </span>
              <LiveValue
                className="text-sm text-muted"
                text={
                  market.touchedAt !== null
                    ? labels.market.touchedAt(clock(market.touchedAt))
                    : labels.market.notTouched
                }
                tone="quiet"
              />
            </div>
            <Swap id={closed ? "waiting" : "trading"}>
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
            </Swap>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <Stat
                badge={<LiveChip live={live} />}
                extra={<StaleNote updatedAt={market.priceUpdatedAt} />}
                label={labels.market.priceNow}
                value={
                  <LiveValue
                    text={
                      market.lastPrice === null
                        ? labels.market.noPrice
                        : formatTokenPrice(market.lastPrice)
                    }
                    value={market.lastPrice === null ? null : Number(market.lastPrice)}
                  />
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
              <Outcome pick={market.settlement.outcome} />
            </div>
            <Settles>
              <p className="text-lg">
                {labels.statePanel.proposedBody(clock(market.settlement.claimsOpenTs))}
              </p>
              <TimeLeftBar
                from={market.settlement.proposedAt}
                label={labels.statePanel.claimsOpenIn}
                size="md"
                to={market.settlement.claimsOpenTs}
              />
            </Settles>
          </Card.Content>
        </Card>
      );
    case "finalized": {
      const { outcome, settlePrice } = market.settlement;
      return (
        <Card className={`border ${outcomeStyle[outcome].tint}`}>
          <Card.Content className="gap-5">
            <div className="flex flex-col gap-3" role="status">
              <div className="flex flex-wrap items-center gap-2">
                <StateChip state="finalized" />
                <span className="text-sm text-muted">{labels.statePanel.finalLabel}</span>
              </div>
              <motion.div
                animate={{ opacity: 1, scale: 1 }}
                className="origin-left"
                initial={{ opacity: 0, scale: 0.9 }}
                transition={spring.pop}
              >
                <OutcomeResult pick={outcome} size="lg" />
              </motion.div>
              <p className="text-lg">{labels.statePanel.finalWhat(outcome)}</p>
            </div>
            <Settles>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                <Stat label={labels.market.settlePrice} value={formatTokenPrice(settlePrice)} />
                <Stat label={labels.market.targetPrice} value={formatTokenPrice(market.k)} />
                <Stat label={labels.market.openingPrice} value={formatTokenPrice(market.p0)} />
              </dl>
              <p className="text-sm text-muted">{labels.statePanel.finalBody}</p>
            </Settles>
          </Card.Content>
        </Card>
      );
    }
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

/**
 * The top of a market page. One panel, whose content follows the market's lifecycle; when the
 * state changes while the page is open, the old panel steps aside and the new one arrives.
 */
export function StatePanel({ market, live = false }: { market: Market; live?: boolean }) {
  return (
    <Swap id={market.state}>
      <Panel live={live} market={market} />
    </Swap>
  );
}
