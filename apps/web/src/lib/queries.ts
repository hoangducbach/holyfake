"use client";

import { useQuery } from "@tanstack/react-query";
import type { Market } from "@/data/types";
import { fetchCandles, fetchMarket, fetchMarkets } from "./api";

/** The api refreshes prices every 15 s, so lists and open markets refetch every 10 s. TanStack pauses this while the tab is hidden. */
export const REFRESH_MS = 10_000;

/** Candles are a heavier read and change once a minute. */
const CANDLES_REFRESH_MS = 30_000;

/** A market keeps changing until it is final or voided. */
function isLive(market: Market | null | undefined): boolean {
  return market != null && market.state !== "finalized" && market.state !== "voided";
}

export function useOpenMarkets() {
  return useQuery({
    queryKey: ["markets", "open"],
    queryFn: () => fetchMarkets("open"),
    refetchInterval: REFRESH_MS,
  });
}

/** The recently closed list. Failing or empty simply leaves the section out, so no retries. */
export function useEndedMarkets() {
  return useQuery({
    queryKey: ["markets", "ended"],
    queryFn: () => fetchMarkets("ended"),
    refetchInterval: REFRESH_MS,
    retry: false,
  });
}

export function useMarket(id: string) {
  return useQuery({
    queryKey: ["market", id],
    queryFn: () => fetchMarket(id),
    refetchInterval: (query) => (isLive(query.state.data) ? REFRESH_MS : false),
  });
}

export function useCandles(id: string, live: boolean) {
  return useQuery({
    queryKey: ["candles", id],
    queryFn: () => fetchCandles(id),
    refetchInterval: live ? CANDLES_REFRESH_MS : false,
    retry: false,
  });
}
