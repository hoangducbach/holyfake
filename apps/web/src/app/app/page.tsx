import { Suspense } from "react";
import { MarketGridSkeleton } from "@/components/market-grid";
import { MarketsView } from "@/components/markets-view";

export default function MarketsPage() {
  return (
    <Suspense fallback={<MarketGridSkeleton />}>
      <MarketsView />
    </Suspense>
  );
}
