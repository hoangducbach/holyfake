import { beforeEach, describe, expect, it } from "vitest";
import { FakeSource, FakeStore, fakeMarket } from "./fakes";
import { chunk, type PriceDeps, runPrices } from "./prices";
import { NOW, silentLog } from "./test-support";

const OPEN_TS = NOW - 1800;

function addMarket(store: FakeStore, over: Partial<(typeof store.markets)[number]> = {}) {
  const id = over.id ?? `m${store.markets.length + 1}`;
  store.markets.push(
    fakeMarket({
      id,
      tokenAddress: `tok-${id}`,
      referencePool: `pool-${id}`,
      openTs: OPEN_TS,
      closeTs: OPEN_TS + 3600,
      ...over,
    }),
  );
}

let source: FakeSource;
let store: FakeStore;
let deps: PriceDeps;

beforeEach(() => {
  source = new FakeSource();
  store = new FakeStore();
  deps = {
    source,
    store,
    now: () => NOW,
    log: silentLog,
  };
});

describe("runPrices", () => {
  it("fetches all open markets' pools in one call and stores price and time", async () => {
    addMarket(store, { id: "a" });
    addMarket(store, { id: "b" });
    addMarket(store, { id: "c" });
    for (const m of store.markets) source.priceByPool.set(m.referencePool, "1.01");
    await runPrices(deps);
    expect(source.calls.prices).toHaveLength(1);
    expect(source.calls.prices[0]).toEqual(["pool-a", "pool-b", "pool-c"]);
    expect(store.markets.map((m) => [m.lastPrice, m.priceUpdatedAt])).toEqual([
      ["1.01", NOW],
      ["1.01", NOW],
      ["1.01", NOW],
    ]);
  });

  it("asks once per pool when several markets share a reference pool", async () => {
    addMarket(store, { id: "a", referencePool: "shared" });
    addMarket(store, { id: "b", referencePool: "shared", kBps: 5000, k: "1.5" });
    source.priceByPool.set("shared", "1.1");
    await runPrices(deps);
    expect(source.calls.prices).toEqual([["shared"]]);
    expect(store.markets.every((m) => m.lastPrice === "1.1")).toBe(true);
  });

  it("splits into several calls above 50 pools", async () => {
    for (let i = 0; i < 120; i++) addMarket(store, { id: `m${i}` });
    await runPrices(deps);
    expect(source.calls.prices.map((c) => c.length)).toEqual([50, 50, 20]);
  });

  it("makes no call when there are no open markets", async () => {
    await runPrices(deps);
    expect(source.calls.prices).toEqual([]);
  });

  it("leaves the old price and time in place when a pool is missing from the response (AC20)", async () => {
    addMarket(store, { id: "a", lastPrice: "1.02", priceUpdatedAt: NOW - 600 });
    await runPrices(deps);
    expect(store.markets[0]).toMatchObject({ lastPrice: "1.02", priceUpdatedAt: NOW - 600 });
  });

  it("moves a market whose close_ts has passed out of open and stops pricing it", async () => {
    addMarket(store, { id: "a", closeTs: NOW - 1, openTs: NOW - 3601 });
    addMarket(store, { id: "b" });
    source.priceByPool.set("pool-a", "1");
    source.priceByPool.set("pool-b", "1");
    await runPrices(deps);
    expect(store.markets.map((m) => m.state)).toEqual(["closed", "open"]);
    expect(source.calls.prices).toEqual([["pool-b"]]);
  });
});

describe("chunk", () => {
  it("splits into groups of at most the size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});
