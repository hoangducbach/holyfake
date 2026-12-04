"use client";

import { Button, buttonVariants, Card, EmptyState } from "@heroui/react";
import { SearchX } from "lucide-react";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { labels } from "@/data/labels";
import {
  CLOSED_PAGE,
  isFiltered,
  matchesFilters,
  parseDurationFilter,
  parseKFilter,
  recentPage,
} from "@/lib/filters";
import { useEndedMarkets, useOpenMarkets } from "@/lib/queries";
import { Attribution } from "./attribution";
import { LoadAlert } from "./load-alert";
import { MarketFilters } from "./market-filters";
import { MarketGrid, MarketGridSkeleton, MarketSection } from "./market-grid";
import { PageHeader } from "./page-header";

function ClearFilters({ variant }: { variant: "secondary" | "tertiary" }) {
  return (
    <NextLink className={buttonVariants({ variant, size: "lg" })} href="/" scroll={false}>
      {labels.markets.clearFilters}
    </NextLink>
  );
}

export function MarketsView() {
  const params = useSearchParams();
  const k = parseKFilter(params.get("k") ?? undefined);
  const duration = parseDurationFilter(params.get("d") ?? undefined);
  const filtered = isFiltered(k, duration);
  const [closedPages, setClosedPages] = useState(1);

  const openQuery = useOpenMarkets();
  const endedQuery = useEndedMarkets();
  // The cards animate in when they replace the skeleton or a filter replaces the list, not when
  // the page opens on a cached list. A filter remounts the grids (`key`), so cards never fly in
  // from where they sat in the old list.
  const filterKey = `${k}:${duration}`;
  const [firstView] = useState(() => ({ pending: openQuery.isPending, filterKey }));
  const animateEntry = firstView.pending || firstView.filterKey !== filterKey;

  const allOpen = openQuery.data ?? [];
  const open = allOpen.filter((m) => matchesFilters(m, k, duration));
  // The ended list may repeat open markets until the API filters by state; show each market once.
  const openIds = new Set(allOpen.map((m) => m.id));
  const closedAll = (endedQuery.data ?? []).filter(
    (m) => m.state !== "open" && !openIds.has(m.id) && matchesFilters(m, k, duration),
  );
  const closed = recentPage(closedAll, closedPages);
  const showing = open.length + closedAll.length;

  const failed = openQuery.isError;
  const hasData = openQuery.data !== undefined;

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-6">
        <PageHeader subtitle={labels.markets.subtitle} title={labels.markets.title} />
        <MarketFilters duration={duration} k={k} />
      </div>

      {failed ? (
        <LoadAlert
          error={openQuery.error}
          hasData={hasData}
          retrying={openQuery.isFetching}
          onRetry={() => void openQuery.refetch()}
        />
      ) : null}

      {openQuery.isPending ? (
        <MarketGridSkeleton />
      ) : hasData && showing === 0 ? (
        <Card>
          <EmptyState className="flex flex-col items-center gap-4 px-6 py-12 text-center">
            <SearchX aria-hidden className="size-8 text-muted" />
            <div className="flex flex-col gap-1">
              <p className="text-lg font-medium text-foreground">
                {filtered ? labels.markets.emptyTitle : labels.markets.noneTitle}
              </p>
              <p className="text-base text-muted">
                {!filtered
                  ? labels.markets.noneBody
                  : allOpen.length > 0
                    ? labels.markets.emptyBody(allOpen.length)
                    : labels.markets.emptyBodyNoneOpen}
              </p>
            </div>
            {filtered ? <ClearFilters variant="secondary" /> : null}
          </EmptyState>
        </Card>
      ) : (
        <>
          {open.length > 0 ? (
            <MarketSection count={open.length} title={labels.markets.open}>
              <MarketGrid key={filterKey} animateEntry={animateEntry} markets={open} />
            </MarketSection>
          ) : filtered && allOpen.length > 0 ? (
            // Closed markets match but no open one does: say so where the open ones would be.
            <MarketSection count={0} title={labels.markets.open}>
              <Card variant="secondary">
                <Card.Content className="flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p>{labels.markets.noneOpenFiltered}</p>
                  <ClearFilters variant="tertiary" />
                </Card.Content>
              </Card>
            </MarketSection>
          ) : null}
          {closed.shown.length > 0 ? (
            <MarketSection count={closedAll.length} title={labels.markets.closed}>
              <MarketGrid key={filterKey} animateEntry={animateEntry} markets={closed.shown} />
              {closed.more > 0 ? (
                <div className="flex justify-center">
                  <Button
                    size="lg"
                    variant="secondary"
                    onPress={() => setClosedPages((p) => p + 1)}
                  >
                    {labels.markets.showMore(Math.min(closed.more, CLOSED_PAGE))}
                  </Button>
                </div>
              ) : null}
            </MarketSection>
          ) : null}
        </>
      )}

      {showing > 0 ? <Attribution /> : null}
    </div>
  );
}
