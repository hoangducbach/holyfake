import type { Market } from "@/data/types";
import { endedOnly } from "./market";

/**
 * The markets list's filter bar, as pure rules: what the URL query means (`parseQuery`), how a
 * query becomes a URL (`serializeQuery`), and which markets it keeps and in what order
 * (`selectMarkets`). The components only wire inputs to these. Everything comes from fields the
 * API already returns.
 */

export const kOptions = ["all", "2500", "5000", "10000"] as const;
export const durationOptions = ["all", "3600", "14400"] as const;
export const statusOptions = ["all", "open", "ended"] as const;
export const sortOptions = ["closing", "newest", "dump_high", "dump_low"] as const;

export type KFilter = (typeof kOptions)[number];
export type DurationFilter = (typeof durationOptions)[number];
export type StatusFilter = (typeof statusOptions)[number];
export type SortKey = (typeof sortOptions)[number];

export interface MarketQuery {
  /** Token symbol or name, as typed. */
  q: string;
  status: StatusFilter;
  k: KFilter;
  duration: DurationFilter;
  touched: boolean;
  sort: SortKey;
}

export const defaultQuery: MarketQuery = {
  q: "",
  status: "all",
  k: "all",
  duration: "all",
  touched: false,
  sort: "closing",
};

export const MAX_SEARCH_LENGTH = 40;

type Param = string | string[] | null | undefined;

const first = (value: Param) => (Array.isArray(value) ? value[0] : (value ?? undefined));

function oneOf<T extends string>(options: readonly T[], value: Param, fallback: T): T {
  return options.find((o) => o === first(value)) ?? fallback;
}

export function parseKFilter(value: Param): KFilter {
  return oneOf(kOptions, value, "all");
}

export function parseDurationFilter(value: Param): DurationFilter {
  return oneOf(durationOptions, value, "all");
}

/** Anything the page does not know becomes the default, so a bad link still opens a list. */
export function parseQuery(get: (name: string) => Param): MarketQuery {
  return {
    q: (first(get("q")) ?? "").trim().slice(0, MAX_SEARCH_LENGTH),
    status: oneOf(statusOptions, get("status"), defaultQuery.status),
    k: parseKFilter(get("k")),
    duration: parseDurationFilter(get("d")),
    touched: first(get("touched")) === "1",
    sort: oneOf(sortOptions, get("sort"), defaultQuery.sort),
  };
}

/** The query string for a query, without "?", leaving out whatever is the default. */
export function serializeQuery(query: MarketQuery): string {
  const params = new URLSearchParams();
  const q = query.q.trim().slice(0, MAX_SEARCH_LENGTH);
  if (q) params.set("q", q);
  if (query.status !== defaultQuery.status) params.set("status", query.status);
  if (query.k !== defaultQuery.k) params.set("k", query.k);
  if (query.duration !== defaultQuery.duration) params.set("d", query.duration);
  if (query.touched) params.set("touched", "1");
  if (query.sort !== defaultQuery.sort) params.set("sort", query.sort);
  return params.toString();
}

/** Anything set at all, the search and the sort included. Shows "Clear filters". */
export function isFiltered(query: MarketQuery): boolean {
  return serializeQuery(query) !== "";
}

/** How many of the filters behind the mobile "Filters" button are set. The search stays visible. */
export function secondaryCount(query: MarketQuery): number {
  return (
    Number(query.status !== defaultQuery.status) +
    Number(query.k !== defaultQuery.k) +
    Number(query.duration !== defaultQuery.duration) +
    Number(query.touched) +
    Number(query.sort !== defaultQuery.sort)
  );
}

const fold = (text: string) => text.toLocaleLowerCase("en-US");

/** The search matches the token's symbol or name, anywhere in it, ignoring case and a leading "$". */
export function matchesSearch(market: Market, q: string): boolean {
  const needle = fold(q.trim().replace(/^\$/, ""));
  if (needle === "") return true;
  return fold(market.token.symbol).includes(needle) || fold(market.token.name).includes(needle);
}

/** The search, target, length and "touched only" filters. Status is applied by `selectMarkets`. */
export function matchesQuery(market: Market, query: MarketQuery): boolean {
  return (
    matchesSearch(market, query.q) &&
    (query.k === "all" || market.kBps === Number(query.k)) &&
    (query.duration === "all" || market.durationSec === Number(query.duration)) &&
    (!query.touched || market.touchedAt !== null)
  );
}

/** A missing dump chance (no price yet) always sorts last, in either direction. */
function dumpChance(market: Market): number | null {
  if (market.dumpChance === null) return null;
  const value = Number(market.dumpChance);
  return Number.isFinite(value) ? value : null;
}

/**
 * The order of a list. Open markets: "closing" is the soonest deadline first. Ended markets all
 * closed already, so "closing" is the most recently closed first. Ties keep a stable order by id.
 */
export function sortMarkets(markets: readonly Market[], sort: SortKey, ended: boolean): Market[] {
  const byId = (a: Market, b: Market) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const compare = (a: Market, b: Market): number => {
    switch (sort) {
      case "closing":
        return ended ? b.closeTs - a.closeTs : a.closeTs - b.closeTs;
      case "newest":
        return b.openTs - a.openTs;
      case "dump_high":
      case "dump_low": {
        const x = dumpChance(a);
        const y = dumpChance(b);
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return sort === "dump_high" ? y - x : x - y;
      }
    }
  };
  return [...markets].sort((a, b) => compare(a, b) || byId(a, b));
}

/**
 * What the list shows: open markets and ended ones, each filtered and sorted. A market in both
 * lists (it just closed) is shown once. `status` hides a whole section.
 */
export function selectMarkets(
  open: readonly Market[],
  ended: readonly Market[],
  query: MarketQuery,
): { open: Market[]; ended: Market[] } {
  const keepOpen = query.status !== "ended";
  const keepEnded = query.status !== "open";
  return {
    open: keepOpen
      ? sortMarkets(
          open.filter((m) => matchesQuery(m, query)),
          query.sort,
          false,
        )
      : [],
    ended: keepEnded
      ? sortMarkets(
          endedOnly(ended, open).filter((m) => m.state !== "open" && matchesQuery(m, query)),
          query.sort,
          true,
        )
      : [],
  };
}

/** How many ended markets the home page shows at first, and how many more each "Show more" adds. */
export const CLOSED_PAGE = 12;

/** The first `pages` pages of an already sorted list, and how many are left out. */
export function firstPages<T>(sorted: readonly T[], pages: number): { shown: T[]; more: number } {
  const shown = sorted.slice(0, Math.max(pages, 1) * CLOSED_PAGE);
  return { shown, more: sorted.length - shown.length };
}
