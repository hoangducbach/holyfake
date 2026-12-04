import { buttonVariants, Card, EmptyState } from "@heroui/react";
import { SearchX } from "lucide-react";
import NextLink from "next/link";
import { MarketFilters } from "@/components/market-filters";
import { MarketGrid, MarketGridSkeleton, MarketSection } from "@/components/market-grid";
import { PageHeader } from "@/components/page-header";
import { labels } from "@/data/labels";
import { listMarkets, mockNow } from "@/data/mock";
import { matchesFilters, parseDurationFilter, parseKFilter } from "@/lib/filters";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function MarketsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const k = parseKFilter(params.k);
  const duration = parseDurationFilter(params.d);
  // `?view=loading` shows the loading state, which the instant mock never reaches on its own.
  const loading = params.view === "loading";

  const markets = loading
    ? []
    : listMarkets(mockNow()).filter((m) => matchesFilters(m, k, duration));
  const open = markets.filter((m) => m.state === "open");
  const closed = markets.filter((m) => m.state !== "open");

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-6">
        <PageHeader subtitle={labels.markets.subtitle} title={labels.markets.title} />
        <MarketFilters duration={duration} k={k} />
      </div>

      {loading ? (
        <MarketGridSkeleton />
      ) : markets.length === 0 ? (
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
    </div>
  );
}
