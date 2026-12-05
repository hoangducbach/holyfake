"use client";

import { useQueries } from "@tanstack/react-query";
import { fetchTrades } from "./api";
import { type Basis, costBasis } from "./pnl";

/** A market's cost basis for the wallet: still loading, not available, or the numbers. */
export type MarketBasis = "loading" | "unavailable" | Basis;

/**
 * What the wallet paid per outcome in each of the given markets, from `GET /markets/:id/trades`.
 * Shares the ["trades", id] cache with the transactions list, so a market page that is open (or
 * was) costs no extra request. While the API's list for a market is still empty it asks again
 * every 20 s, because the API fills a market's history in from the chain the first time.
 */
export function useWalletBasis(
  marketIds: readonly string[],
  wallet: string | null,
): Record<string, MarketBasis> {
  const results = useQueries({
    queries: marketIds.map((id) => ({
      queryKey: ["trades", id],
      queryFn: () => fetchTrades(id),
      enabled: wallet !== null,
      retry: false,
      staleTime: 30_000,
      refetchInterval: (query: { state: { data: unknown[] | undefined } }) =>
        query.state.data && query.state.data.length > 0 ? false : 20_000,
    })),
  });
  const out: Record<string, MarketBasis> = {};
  marketIds.forEach((id, i) => {
    const result = results[i];
    if (wallet === null || !result) {
      out[id] = "unavailable";
    } else if (result.isError) {
      out[id] = "unavailable";
    } else if (result.data === undefined) {
      out[id] = "loading";
    } else {
      out[id] = costBasis(result.data, wallet) ?? "unavailable";
    }
  });
  return out;
}
