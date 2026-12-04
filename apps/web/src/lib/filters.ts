import type { Market } from "@/data/types";

export const kOptions = ["all", "2500", "5000", "10000"] as const;
export const durationOptions = ["all", "3600", "14400"] as const;

export type KFilter = (typeof kOptions)[number];
export type DurationFilter = (typeof durationOptions)[number];

export function parseKFilter(value: string | string[] | undefined): KFilter {
  return kOptions.find((o) => o === value) ?? "all";
}

export function parseDurationFilter(value: string | string[] | undefined): DurationFilter {
  return durationOptions.find((o) => o === value) ?? "all";
}

export const isFiltered = (k: KFilter, duration: DurationFilter) =>
  k !== "all" || duration !== "all";

/** How many ended markets the home page shows at first, and how many more each "Show more" adds. */
export const CLOSED_PAGE = 12;

/** The most recently closed markets first, `pages` pages of them, and how many are left out. */
export function recentPage<T extends { closeTs: number }>(
  markets: readonly T[],
  pages: number,
): { shown: T[]; more: number } {
  const sorted = [...markets].sort((a, b) => b.closeTs - a.closeTs);
  const shown = sorted.slice(0, Math.max(pages, 1) * CLOSED_PAGE);
  return { shown, more: sorted.length - shown.length };
}

export function matchesFilters(market: Market, k: KFilter, duration: DurationFilter): boolean {
  return (
    (k === "all" || market.kBps === Number(k)) &&
    (duration === "all" || market.durationSec === Number(duration))
  );
}
