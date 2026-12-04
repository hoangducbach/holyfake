"use client";

import { Button, buttonVariants, Card, Chip, Table } from "@heroui/react";
import { CircleAlert, CircleCheck, CircleX, HandCoins, Hourglass } from "lucide-react";
import NextLink from "next/link";
import { labels } from "@/data/labels";
import type { Market, Position } from "@/data/types";
import { formatTimeLeft, formatUsdc } from "@/lib/format";
import { targetParts } from "@/lib/market";
import type { PositionStatus } from "@/lib/positions";
import { useNow } from "@/lib/use-now";
import { TokenAvatar } from "./market-bits";
import { OutcomeChip } from "./outcome";
import { ShareButton } from "./share-button";
import { useClock } from "./time";

export type PositionRow = { position: Position; market: Market; status: PositionStatus };

function StatusChip({ status }: { status: PositionStatus }) {
  const clock = useClock();
  const now = useNow();
  switch (status.kind) {
    case "claimable":
      return (
        <Chip color="accent" variant="soft">
          <CircleCheck aria-hidden className="size-4" />
          <Chip.Label>
            {status.refund ? labels.positions.statusRefund : labels.positions.statusClaimable}
          </Chip.Label>
        </Chip>
      );
    case "open":
      return (
        <Chip variant="secondary">
          <Hourglass aria-hidden className="size-4" />
          <Chip.Label className="tabular-nums">
            {now === null
              ? labels.positions.statusOpenNoTime
              : labels.positions.statusOpen(formatTimeLeft(status.closeTs - now))}
          </Chip.Label>
        </Chip>
      );
    case "challenge":
      return (
        <Chip variant="secondary">
          <Hourglass aria-hidden className="size-4" />
          <Chip.Label className="tabular-nums">
            {labels.positions.statusChallenge(clock(status.claimsOpenTs))}
          </Chip.Label>
        </Chip>
      );
    case "review":
      return (
        <Chip color="warning" variant="soft">
          <CircleAlert aria-hidden className="size-4" />
          <Chip.Label>{labels.positions.statusReview}</Chip.Label>
        </Chip>
      );
    case "lost":
      return (
        <Chip variant="secondary">
          <CircleX aria-hidden className="size-4" />
          <Chip.Label>{labels.positions.statusLost}</Chip.Label>
        </Chip>
      );
  }
}

function Action({ row, fullWidth = false }: { row: PositionRow; fullWidth?: boolean }) {
  const { status, market, position } = row;
  if (status.kind === "claimable") {
    const wonFake =
      market.state === "finalized" &&
      market.settlement.outcome === "fake" &&
      position.outcome === "fake";
    return (
      <div className={`flex gap-2 ${fullWidth ? "flex-col" : "justify-end"}`}>
        <Button fullWidth={fullWidth} size="lg" variant="primary">
          <HandCoins aria-hidden className="size-4" />
          {labels.result.claimAmount(formatUsdc(status.amount))}
        </Button>
        {wonFake ? (
          <ShareButton
            amount={status.amount}
            fullWidth={fullWidth}
            market={market}
            position={position}
          />
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex justify-end">
      <NextLink
        aria-label={labels.positions.viewMarket(market.token.symbol)}
        className={buttonVariants({ variant: "tertiary", size: "lg", fullWidth })}
        href={`/markets/${market.id}`}
      >
        {labels.positions.view}
      </NextLink>
    </div>
  );
}

function MarketName({ market }: { market: Market }) {
  const { kLevel, duration } = targetParts(market);
  return (
    <div className="flex items-center gap-3">
      <TokenAvatar size="sm" token={market.token} />
      <div className="flex flex-col">
        <NextLink className="font-medium hover:underline" href={`/markets/${market.id}`}>
          {market.token.symbol}
        </NextLink>
        <span className="text-sm text-muted tabular-nums">
          {labels.market.target(kLevel, duration)}
        </span>
      </div>
    </div>
  );
}

function payIfRight(row: PositionRow): string {
  return formatUsdc(row.position.shares);
}

export function PositionsTable({ rows }: { rows: PositionRow[] }) {
  return (
    <Table>
      <Table.ScrollContainer>
        <Table.Content aria-label={labels.positions.tableLabel}>
          <Table.Header>
            <Table.Column isRowHeader>{labels.positions.colMarket}</Table.Column>
            <Table.Column>{labels.positions.colPick}</Table.Column>
            <Table.Column>{labels.positions.colPaid}</Table.Column>
            <Table.Column>{labels.positions.colPays}</Table.Column>
            <Table.Column>{labels.positions.colStatus}</Table.Column>
            <Table.Column className="text-right">{labels.positions.colAction}</Table.Column>
          </Table.Header>
          <Table.Body>
            {rows.map((row) => (
              <Table.Row key={row.position.marketId} id={row.position.marketId}>
                <Table.Cell>
                  <MarketName market={row.market} />
                </Table.Cell>
                <Table.Cell>
                  <OutcomeChip pick={row.position.outcome} size="sm" />
                </Table.Cell>
                <Table.Cell className="tabular-nums">{formatUsdc(row.position.cost)}</Table.Cell>
                <Table.Cell className="tabular-nums">{payIfRight(row)}</Table.Cell>
                <Table.Cell>
                  <StatusChip status={row.status} />
                </Table.Cell>
                <Table.Cell>
                  <Action row={row} />
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}

export function PositionCards({ rows }: { rows: PositionRow[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {rows.map((row) => (
        <li key={row.position.marketId}>
          <Card className="gap-4">
            <Card.Header className="flex-row items-center justify-between gap-2">
              <MarketName market={row.market} />
              <OutcomeChip pick={row.position.outcome} size="sm" />
            </Card.Header>
            <Card.Content className="gap-4">
              <dl className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <dt className="text-sm text-muted">{labels.positions.colPaid}</dt>
                  <dd className="font-medium tabular-nums">{formatUsdc(row.position.cost)}</dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="text-sm text-muted">{labels.positions.colPays}</dt>
                  <dd className="font-medium tabular-nums">{payIfRight(row)}</dd>
                </div>
              </dl>
              <StatusChip status={row.status} />
            </Card.Content>
            <Card.Footer>
              <div className="w-full">
                <Action fullWidth row={row} />
              </div>
            </Card.Footer>
          </Card>
        </li>
      ))}
    </ul>
  );
}
