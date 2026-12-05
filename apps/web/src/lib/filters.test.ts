import { describe, expect, it } from "vitest";
import type { Market } from "@/data/types";
import {
  CLOSED_PAGE,
  defaultQuery,
  firstPages,
  isFiltered,
  type MarketQuery,
  matchesSearch,
  parseQuery,
  secondaryCount,
  selectMarkets,
  serializeQuery,
  sortMarkets,
} from "./filters";

type Spec = {
  id: string;
  symbol?: string;
  name?: string;
  state?: Market["state"];
  kBps?: number;
  durationSec?: number;
  openTs?: number;
  closeTs?: number;
  touchedAt?: number | null;
  dumpChance?: string | null;
};

function market(spec: Spec): Market {
  return {
    id: spec.id,
    token: {
      symbol: spec.symbol ?? "AAA",
      name: spec.name ?? "Alpha",
      address: "x",
      imageUrl: null,
    },
    poolAddress: "p",
    p0: "1",
    k: "1.5",
    kBps: spec.kBps ?? 5000,
    durationSec: spec.durationSec ?? 3600,
    openTs: spec.openTs ?? 100,
    closeTs: spec.closeTs ?? 200,
    touchedAt: spec.touchedAt ?? null,
    lastPrice: null,
    priceUpdatedAt: null,
    prices: { miss: "0.3", hold: "0.3", fake: "0.4" },
    dumpChance: spec.dumpChance === undefined ? "0.5" : spec.dumpChance,
    chain: null,
    state: spec.state ?? "open",
  } as Market;
}

const get = (query: string) => {
  const params = new URLSearchParams(query);
  return (name: string) => params.get(name);
};

describe("parseQuery", () => {
  it("is the default for an empty query", () => {
    expect(parseQuery(get(""))).toEqual(defaultQuery);
  });

  it("reads every field", () => {
    expect(parseQuery(get("q=pepe&status=ended&k=10000&d=14400&touched=1&sort=dump_high"))).toEqual(
      {
        q: "pepe",
        status: "ended",
        k: "10000",
        duration: "14400",
        touched: true,
        sort: "dump_high",
      },
    );
  });

  it("falls back to the default for values it does not know", () => {
    expect(parseQuery(get("status=maybe&k=7&d=1&touched=yes&sort=random"))).toEqual(defaultQuery);
  });

  it("trims and caps the search", () => {
    expect(parseQuery(get("q=%20%20sol%20")).q).toBe("sol");
    expect(parseQuery(get(`q=${"a".repeat(200)}`)).q).toHaveLength(40);
  });

  it("takes the first of a repeated value", () => {
    const params = new Map<string, string[]>([["k", ["5000", "2500"]]]);
    expect(parseQuery((n) => params.get(n)).k).toBe("5000");
  });
});

describe("serializeQuery", () => {
  it("leaves out defaults", () => {
    expect(serializeQuery(defaultQuery)).toBe("");
    expect(serializeQuery({ ...defaultQuery, q: "  " })).toBe("");
  });

  it("round-trips every non-default value", () => {
    const query: MarketQuery = {
      q: "dog & cat",
      status: "open",
      k: "2500",
      duration: "3600",
      touched: true,
      sort: "newest",
    };
    expect(parseQuery(get(serializeQuery(query)))).toEqual(query);
  });
});

describe("isFiltered and secondaryCount", () => {
  it("shows Clear for anything set, but counts the search apart from the Filters button", () => {
    expect(isFiltered(defaultQuery)).toBe(false);
    expect(isFiltered({ ...defaultQuery, q: "a" })).toBe(true);
    expect(isFiltered({ ...defaultQuery, sort: "newest" })).toBe(true);
    expect(secondaryCount({ ...defaultQuery, q: "a" })).toBe(0);
    expect(
      secondaryCount({
        q: "a",
        status: "open",
        k: "2500",
        duration: "3600",
        touched: true,
        sort: "newest",
      }),
    ).toBe(5);
  });
});

describe("matchesSearch", () => {
  const m = market({ id: "1", symbol: "BONK", name: "Bonk Inu" });
  it("matches symbol or name, anywhere, ignoring case and a leading $", () => {
    expect(matchesSearch(m, "")).toBe(true);
    expect(matchesSearch(m, "bon")).toBe(true);
    expect(matchesSearch(m, "$BONK")).toBe(true);
    expect(matchesSearch(m, "inu")).toBe(true);
    expect(matchesSearch(m, "wif")).toBe(false);
  });
});

describe("sortMarkets", () => {
  const a = market({ id: "a", closeTs: 300, openTs: 10, dumpChance: "0.2" });
  const b = market({ id: "b", closeTs: 100, openTs: 30, dumpChance: "0.8" });
  const c = market({ id: "c", closeTs: 200, openTs: 20, dumpChance: null });
  const ids = (list: Market[]) => list.map((m) => m.id);

  it("closing: soonest first for open, latest first for ended", () => {
    expect(ids(sortMarkets([a, b, c], "closing", false))).toEqual(["b", "c", "a"]);
    expect(ids(sortMarkets([a, b, c], "closing", true))).toEqual(["a", "c", "b"]);
  });

  it("newest opened first", () => {
    expect(ids(sortMarkets([a, b, c], "newest", false))).toEqual(["b", "c", "a"]);
  });

  it("dump chance, with a missing one last in both directions", () => {
    expect(ids(sortMarkets([a, b, c], "dump_high", false))).toEqual(["b", "a", "c"]);
    expect(ids(sortMarkets([a, b, c], "dump_low", false))).toEqual(["a", "b", "c"]);
  });

  it("breaks ties by id and does not change the list it was given", () => {
    const x = market({ id: "x", closeTs: 5 });
    const y = market({ id: "y", closeTs: 5 });
    const list = [y, x];
    expect(ids(sortMarkets(list, "closing", false))).toEqual(["x", "y"]);
    expect(ids(list)).toEqual(["y", "x"]);
  });
});

describe("selectMarkets", () => {
  const open1 = market({ id: "o1", symbol: "PEPE", closeTs: 500, touchedAt: 150 });
  const open2 = market({ id: "o2", symbol: "WIF", kBps: 10000, closeTs: 400 });
  const ended1 = market({ id: "e1", symbol: "PEPE", state: "finalized", closeTs: 90 });
  const ended2 = market({ id: "e2", symbol: "DOGE", state: "closed", closeTs: 95, touchedAt: 80 });
  const ids = (list: Market[]) => list.map((m) => m.id);
  const all = (query: Partial<MarketQuery>) =>
    selectMarkets([open1, open2], [ended1, ended2], { ...defaultQuery, ...query });

  it("shows both sections by default, each in its own order", () => {
    const { open, ended } = all({});
    expect(ids(open)).toEqual(["o2", "o1"]);
    expect(ids(ended)).toEqual(["e2", "e1"]);
  });

  it("status hides a whole section", () => {
    expect(ids(all({ status: "open" }).ended)).toEqual([]);
    expect(ids(all({ status: "ended" }).open)).toEqual([]);
    expect(ids(all({ status: "ended" }).ended)).toEqual(["e2", "e1"]);
  });

  it("combines search, target, length and touched only", () => {
    expect(ids(all({ q: "pepe" }).open)).toEqual(["o1"]);
    expect(ids(all({ q: "pepe" }).ended)).toEqual(["e1"]);
    expect(ids(all({ k: "10000" }).open)).toEqual(["o2"]);
    expect(ids(all({ duration: "14400" }).open)).toEqual([]);
    const touched = all({ touched: true });
    expect(ids(touched.open)).toEqual(["o1"]);
    expect(ids(touched.ended)).toEqual(["e2"]);
  });

  it("shows a market that is in both lists once, as open", () => {
    const { open, ended } = selectMarkets([open1], [{ ...open1 }, ended1], defaultQuery);
    expect(ids(open)).toEqual(["o1"]);
    expect(ids(ended)).toEqual(["e1"]);
  });

  it("never lists an open market as ended", () => {
    expect(ids(selectMarkets([], [open2], defaultQuery).ended)).toEqual([]);
  });
});

const items = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("firstPages", () => {
  it("shows one page, adds a page each time, and never shows more than there is", () => {
    const one = firstPages(items(30), 1);
    expect(one.shown).toHaveLength(CLOSED_PAGE);
    expect(one.more).toBe(30 - CLOSED_PAGE);
    expect(firstPages(items(30), 2).shown).toHaveLength(CLOSED_PAGE * 2);
    expect(firstPages(items(30), 3)).toMatchObject({ more: 0 });
  });

  it("keeps the order, handles a short list and treats zero pages as one", () => {
    expect(firstPages([3, 1, 2], 1).shown).toEqual([3, 1, 2]);
    expect(firstPages(items(5), 0).shown).toHaveLength(5);
    expect(firstPages([], 1)).toEqual({ shown: [], more: 0 });
  });
});
