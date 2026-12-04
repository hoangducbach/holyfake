import { Card, Skeleton } from "@heroui/react";
import type { ReactNode } from "react";
import { labels } from "@/data/labels";
import type { Market } from "@/data/types";
import { MarketCard } from "./market-card";

export function MarketGrid({ markets }: { markets: Market[] }) {
  return (
    <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {markets.map((m) => (
        <li key={m.id}>
          <MarketCard market={m} />
        </li>
      ))}
    </ul>
  );
}

export function MarketSection({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="flex items-baseline gap-2 text-lg font-medium">
        {title}
        <span className="text-sm text-muted tabular-nums">{count}</span>
      </h2>
      {children}
    </section>
  );
}

function CardSkeleton() {
  return (
    <Card className="gap-4">
      <Card.Header className="flex-row items-center gap-3">
        <Skeleton className="size-10 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-20 rounded-md" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </div>
        <Skeleton className="h-6 w-24 rounded-full" />
      </Card.Header>
      <Card.Content className="gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-10 w-24 rounded-md" />
          <Skeleton className="h-4 w-56 rounded-md" />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-5 rounded-md" />
          ))}
        </div>
      </Card.Content>
      <Card.Footer className="flex-col items-stretch gap-3">
        <Skeleton className="h-9 rounded-md" />
        <Skeleton className="h-7 w-24 rounded-full" />
      </Card.Footer>
    </Card>
  );
}

export function MarketGridSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only" role="status">
        {labels.markets.loading}
      </span>
      <Skeleton className="h-7 w-32 rounded-md" />
      <ul aria-hidden className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <li key={i}>
            <CardSkeleton />
          </li>
        ))}
      </ul>
    </div>
  );
}
