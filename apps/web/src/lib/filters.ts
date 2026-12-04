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

export function matchesFilters(market: Market, k: KFilter, duration: DurationFilter): boolean {
  return (
    (k === "all" || market.kBps === Number(k)) &&
    (duration === "all" || market.durationSec === Number(duration))
  );
}
