"use client";

import { Button, buttonVariants, Card, EmptyState, Skeleton } from "@heroui/react";
import { Inbox, Wallet } from "lucide-react";
import NextLink from "next/link";
import { labels } from "@/data/labels";
import { formatUsdcExact } from "@/lib/amounts";
import { useHoldings } from "@/lib/chain-queries";
import { outcomeOrder } from "@/lib/market";
import { formatSignedUsdc, positionPnl } from "@/lib/pnl";
import { positionGroup, positionStatus, positionValue, summarize } from "@/lib/positions";
import { outcomeIndex } from "@/lib/trade";
import { useNow } from "@/lib/use-now";
import { useWalletBasis } from "@/lib/use-wallet-basis";
import { InfoTip } from "./info-tip";
import { LiveValue } from "./motion";
import { PositionCards, type PositionRow, PositionsTable } from "./positions-list";
import { useWallet } from "./wallet/wallet-provider";
import { appHref } from "@/lib/routes";

const groupOrder = { claimable: 0, waiting: 1, lost: 2 } as const;

function Stat({
  label,
  value,
  sub,
  loud = false,
  valueClass = "",
  help,
}: {
  label: string;
  value: string;
  sub: string;
  loud?: boolean;
  valueClass?: string;
  help?: string;
}) {
  return (
    <Card variant={loud ? "default" : "secondary"}>
      <Card.Content className="gap-1">
        <span className="flex items-center gap-1 text-sm text-muted [.light_&]:text-foreground">
          {label}
          {help ? <InfoTip label={label}>{help}</InfoTip> : null}
        </span>
        <LiveValue
          className={`self-start font-semibold tabular-nums ${loud ? "text-4xl" : "text-2xl"} ${valueClass}`}
          text={value}
          tone="quiet"
        />
        <span className="text-sm text-muted [.light_&]:text-foreground">{sub}</span>
      </Card.Content>
    </Card>
  );
}

function Empty({ body, action }: { body: string; action: React.ReactNode }) {
  return (
    <Card>
      <EmptyState className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <Inbox aria-hidden className="size-8 text-muted" />
        <div className="flex flex-col gap-1">
          <p className="text-lg font-medium text-foreground">{labels.positions.emptyTitle}</p>
          <p className="text-base text-muted">{body}</p>
        </div>
        {action}
      </EmptyState>
    </Card>
  );
}

/** The wallet's real holdings across every market the API lists, from the chain. */
export function PositionsView() {
  const { account, openConnect } = useWallet();
  const holdings = useHoldings();
  const now = useNow();
  const marketIds = (holdings.data ?? [])
    .filter(({ balances }) => balances.some((b) => b > 0n))
    .map(({ market }) => market.id);
  const bases = useWalletBasis(marketIds, account?.address ?? null);

  if (!account) {
    return (
      <Empty
        action={
          <Button size="lg" variant="primary" onPress={openConnect}>
            <Wallet aria-hidden className="size-4" />
            {labels.wallet.connect}
          </Button>
        }
        body={labels.wallet.connectToSee}
      />
    );
  }

  if (!holdings.data || now === null) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only" role="status">
          {labels.positions.loading}
        </span>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const rows: PositionRow[] = holdings.data
    .flatMap(({ market, account: onChain, balances }) =>
      outcomeOrder
        .filter((outcome) => balances[outcomeIndex[outcome]] > 0n)
        .map((outcome) => {
          const shares = balances[outcomeIndex[outcome]];
          const status = positionStatus(onChain, outcome, shares, now);
          const value = positionValue(status, outcome, shares, market.prices);
          const basis = bases[market.id];
          const pnl =
            value === null || basis === undefined || typeof basis === "string"
              ? null
              : positionPnl(basis, outcome, shares, value);
          return { market, outcome, shares, status, value, pnl, basis };
        }),
    )
    .sort((a, b) => groupOrder[positionGroup(a.status)] - groupOrder[positionGroup(b.status)]);

  if (rows.length === 0) {
    return (
      <Empty
        action={
          <NextLink className={buttonVariants({ variant: "primary", size: "lg" })} href={appHref()}>
            {labels.positions.browse}
          </NextLink>
        }
        body={labels.positions.emptyBody}
      />
    );
  }

  const totals = summarize(rows.map((r) => ({ ...r, marketId: r.market.id })));
  const pnlTone =
    totals.pnl.amount > 0n ? "text-success" : totals.pnl.amount < 0n ? "text-danger" : "";
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          loud
          label={labels.positions.readyToClaim}
          sub={labels.positions.marketsCount(totals.claimableCount)}
          value={formatUsdcExact(totals.claimable)}
        />
        <Stat
          help={labels.positions.valueHelp}
          label={labels.positions.stillWaiting}
          sub={labels.positions.upTo(formatUsdcExact(totals.waiting))}
          value={totals.waitingValue === null ? "—" : formatUsdcExact(totals.waitingValue)}
        />
        <Stat
          label={labels.positions.lost}
          sub={labels.positions.lostSub}
          value={labels.positions.marketsCount(totals.lostCount)}
        />
        <Stat
          help={labels.pnl.help}
          label={labels.pnl.label}
          sub={
            totals.pnl.count > 0
              ? labels.positions.pnlSub(totals.pnl.count, rows.length)
              : labels.pnl.unavailable
          }
          value={totals.pnl.count > 0 ? formatSignedUsdc(totals.pnl.amount) : "—"}
          valueClass={pnlTone}
        />
      </div>
      <div className="hidden md:block">
        <PositionsTable rows={rows} />
      </div>
      <div className="md:hidden">
        <PositionCards rows={rows} />
      </div>
    </>
  );
}
