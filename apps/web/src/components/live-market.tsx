"use client";

import { Card, Skeleton } from "@heroui/react";
import { notFound } from "next/navigation";
import { labels } from "@/data/labels";
import { useCandles, useMarket } from "@/lib/queries";
import { LoadAlert } from "./load-alert";
import { MarketDetail } from "./market-detail";

function MarketSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <span className="sr-only" role="status">
        {labels.market.loading}
      </span>
      <Skeleton className="h-5 w-28 rounded-md" />
      <div className="flex items-center gap-3">
        <Skeleton className="size-12 shrink-0 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-24 rounded-md" />
          <Skeleton className="h-4 w-36 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-40 rounded-xl" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Skeleton className="h-96 rounded-xl lg:order-last" />
        <Skeleton className="h-96 rounded-xl lg:col-span-2" />
      </div>
    </div>
  );
}

/** A market from the API. Positions and the buy quote stay mock until the chain exists. */
export function LiveMarket({ id, walletConnected }: { id: string; walletConnected: boolean }) {
  const query = useMarket(id);
  const market = query.data;
  const candles = useCandles(id, market?.state === "open" || market?.state === "closed");

  if (market === null) notFound();
  if (market === undefined) {
    if (query.isError) {
      return (
        <Card>
          <Card.Content>
            <LoadAlert
              error={query.error}
              hasData={false}
              retrying={query.isFetching}
              onRetry={() => void query.refetch()}
            />
          </Card.Content>
        </Card>
      );
    }
    return <MarketSkeleton />;
  }

  return (
    <MarketDetail
      candles={candles.isPending ? undefined : candles.data}
      holding={null}
      market={market}
      notice={
        query.isError ? (
          <LoadAlert
            error={query.error}
            hasData
            retrying={false}
            onRetry={() => void query.refetch()}
          />
        ) : null
      }
      walletConnected={walletConnected}
    />
  );
}
