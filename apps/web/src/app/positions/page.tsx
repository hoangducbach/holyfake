import { buttonVariants, Card, EmptyState } from "@heroui/react";
import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import NextLink from "next/link";
import { PageHeader } from "@/components/page-header";
import { PositionCards, type PositionRow, PositionsTable } from "@/components/positions-list";
import { labels } from "@/data/labels";
import { listPositions, mockNow } from "@/data/mock";
import { formatUsdc } from "@/lib/format";
import { positionGroup, positionStatus, summarize } from "@/lib/positions";

export const metadata: Metadata = { title: `${labels.positions.title} · ${labels.appName}` };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const groupOrder = { claimable: 0, waiting: 1, lost: 2 } as const;

function Stat({
  label,
  value,
  sub,
  loud = false,
}: {
  label: string;
  value: string;
  sub: string;
  loud?: boolean;
}) {
  return (
    <Card variant={loud ? "default" : "secondary"}>
      <Card.Content className="gap-1">
        <span className="text-sm text-muted">{label}</span>
        <span className={`font-semibold tabular-nums ${loud ? "text-4xl" : "text-2xl"}`}>
          {value}
        </span>
        <span className="text-sm text-muted">{sub}</span>
      </Card.Content>
    </Card>
  );
}

export default async function PositionsPage({ searchParams }: { searchParams: SearchParams }) {
  // `?view=empty` shows the empty state.
  const empty = (await searchParams).view === "empty";
  const rows: PositionRow[] = empty
    ? []
    : listPositions(mockNow())
        .map(({ position, market }) => ({
          position,
          market,
          status: positionStatus(position, market),
        }))
        .sort((a, b) => groupOrder[positionGroup(a.status)] - groupOrder[positionGroup(b.status)]);
  const totals = summarize(rows);

  return (
    <div className="flex flex-col gap-10">
      <PageHeader subtitle={labels.positions.subtitle} title={labels.positions.title} />

      {rows.length === 0 ? (
        <Card>
          <EmptyState className="flex flex-col items-center gap-4 px-6 py-12 text-center">
            <Inbox aria-hidden className="size-8 text-muted" />
            <div className="flex flex-col gap-1">
              <p className="text-lg font-medium text-foreground">{labels.positions.emptyTitle}</p>
              <p className="text-base text-muted">{labels.positions.emptyBody}</p>
            </div>
            <NextLink className={buttonVariants({ variant: "primary", size: "lg" })} href="/">
              {labels.positions.browse}
            </NextLink>
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Stat
              loud
              label={labels.positions.readyToClaim}
              sub={labels.positions.marketsCount(totals.claimableCount)}
              value={formatUsdc(totals.claimable)}
            />
            <Stat
              label={labels.positions.stillWaiting}
              sub={labels.positions.marketsCount(totals.waitingCount)}
              value={formatUsdc(totals.waiting)}
            />
            <Stat
              label={labels.positions.lost}
              sub={labels.positions.marketsCount(totals.lostCount)}
              value={formatUsdc(totals.lost)}
            />
          </div>
          <div className="hidden md:block">
            <PositionsTable rows={rows} />
          </div>
          <div className="md:hidden">
            <PositionCards rows={rows} />
          </div>
        </>
      )}
    </div>
  );
}
