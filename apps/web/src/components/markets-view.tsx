"use client";

import { buttonVariants, Card, EmptyState } from "@heroui/react";
import { SearchX } from "lucide-react";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { labels } from "@/data/labels";
import { matchesFilters, parseDurationFilter, parseKFilter } from "@/lib/filters";
import { useEndedMarkets, useOpenMarkets } from "@/lib/queries";
import { Attribution } from "./attribution";
import { LoadAlert } from "./load-alert";
import { MarketFilters } from "./market-filters";
import { MarketGrid, MarketGridSkeleton, MarketSection } from "./market-grid";
import { PageHeader } from "./page-header";

export function MarketsView() {
  const params = useSearchParams();
  const k = parseKFilter(params.get("k") ?? undefined);
  const duration = parseDurationFilter(params.get("d") ?? undefined);

  const openQuery = useOpenMarkets();
  const endedQuery = useEndedMarkets();

  const open = (openQuery.data ?? []).filter((m) => matchesFilters(m, k, duration));
  // The ended list may repeat open markets until the API filters by state; show each market once.
  const openIds = new Set((openQuery.data ?? []).map((m) => m.id));
  const closed = (endedQuery.data ?? []).filter(
    (m) => m.state !== "open" && !openIds.has(m.id) && matchesFilters(m, k, duration),
  );
  const showing = open.length + closed.length;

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
              <p className="text-lg font-medium text-foreground">{labels.markets.emptyTitle}</p>
              <p className="text-base text-muted">{labels.markets.emptyBody}</p>
            </div>
            <NextLink className={buttonVariants({ variant: "secondary", size: "lg" })} href="/">
              {labels.markets.showAll}
            </NextLink>
          </EmptyState>
        </Card>
      ) : (
        <>
          {open.length > 0 ? (
            <MarketSection count={open.length} title={labels.markets.open}>
              <MarketGrid markets={open} />
            </MarketSection>
          ) : null}
          {closed.length > 0 ? (
            <MarketSection count={closed.length} title={labels.markets.closed}>
              <MarketGrid markets={closed} />
            </MarketSection>
          ) : null}
        </>
      )}

      {showing > 0 ? <Attribution /> : null}
    </div>
  );
}
