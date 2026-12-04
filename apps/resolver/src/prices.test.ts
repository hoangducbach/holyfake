import { config } from "@holyfake/config";
import { beforeEach, describe, expect, it } from "vitest";
import { FakeSource, FakeStore } from "./fakes";
import { type PriceDeps, runPrices } from "./prices";
import { candle, NOW, silentLog } from "./test-support";

const OPEN_TS = NOW - 1800;

function addMarket(store: FakeStore, over: Partial<(typeof store.markets)[number]> = {}) {
  const id = over.id ?? `m${store.markets.length + 1}`;
  store.markets.push({
    id,
    tokenAddress: `tok-${id}`,
    referencePool: `pool-${id}`,
    p0: "1",
    k: "1.25",
    kBps: 2500,
    durationSec: 3600,
    openTs: OPEN_TS,
    closeTs: OPEN_TS + 3600,
    state: "open",
    touchedAt: null,
    lastPrice: null,
    priceUpdatedAt: null,
    onchainAddress: null,
    ...over,
  });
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
    touchProbeRatio: config.settle.touchProbeRatio,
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

  describe("touch", () => {
    it("does not fetch candles while the price is under 97% of K", async () => {
      addMarket(store);
      source.priceByPool.set("pool-m1", "1.2");
      await runPrices(deps);
      expect(source.calls.candles).toEqual([]);
      expect(store.markets[0]?.touchedAt).toBeNull();
    });

    it("sets touched_at from the first candle close at or above K, not from the spot price", async () => {
      addMarket(store);
      source.priceByPool.set("pool-m1", "1.3");
      source.candlesByPool.set("pool-m1", [
        candle(OPEN_TS, "1.0"),
        candle(OPEN_TS + 600, "1.26"),
        candle(OPEN_TS + 660, "1.3"),
      ]);
      await runPrices(deps);
      expect(source.calls.candles).toEqual(["pool-m1"]);
      expect(store.markets[0]?.touchedAt).toBe(OPEN_TS + 600);
    });

    it("stays untouched when the spot price is above K but no candle closed at or above K", async () => {
      addMarket(store);
      source.priceByPool.set("pool-m1", "1.4");
      source.candlesByPool.set("pool-m1", [candle(OPEN_TS + 600, "1.1", { h: "1.9" })]);
      await runPrices(deps);
      expect(store.markets[0]?.touchedAt).toBeNull();
    });

    it("does not fetch candles again for a market that is already touched", async () => {
      addMarket(store, { touchedAt: OPEN_TS + 60 });
      source.priceByPool.set("pool-m1", "2");
      await runPrices(deps);
      expect(source.calls.candles).toEqual([]);
      expect(store.markets[0]?.touchedAt).toBe(OPEN_TS + 60);
    });

    it("fetches a shared pool's candles once for several markets", async () => {
      addMarket(store, { id: "a", referencePool: "shared" });
      addMarket(store, { id: "b", referencePool: "shared", kBps: 5000, k: "1.5" });
      source.priceByPool.set("shared", "1.26");
      source.candlesByPool.set("shared", [candle(OPEN_TS + 600, "1.26")]);
      await runPrices(deps);
      expect(source.calls.candles).toEqual(["shared"]);
      expect(store.markets.map((m) => m.touchedAt)).toEqual([OPEN_TS + 600, null]);
    });
  });
});
