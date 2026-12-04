import { beforeEach, describe, expect, it } from "vitest";
import { type CandleDeps, candleLimit, finishedCandles, runCandles } from "./candles";
import { FakeSource, FakeStore, fakeMarket } from "./fakes";
import { candle, NOW, silentLog } from "./test-support";

const need = (over = {}) => ({
  pool: "p",
  minOpenTs: NOW - 600,
  maxDurationSec: 3600,
  lastCandleT: null,
  ...over,
});

describe("finishedCandles", () => {
  it("drops the minute still in progress and anything after it", () => {
    const candles = [candle(NOW - 120, "1"), candle(NOW - 60, "1"), candle(NOW, "1")];
    expect(finishedCandles(candles, NOW).map((c) => c.t)).toEqual([NOW - 120, NOW - 60]);
    expect(finishedCandles([candle(NOW - 30, "1")], NOW + 29)).toEqual([]);
  });
});

describe("candleLimit", () => {
  it("covers the 5 minutes before the earliest open and now, plus the minute in progress, on first fetch", () => {
    expect(candleLimit(NOW, need())).toBe(16);
  });
  it("is capped at the longest period plus the 5 minute P0 window plus the minute in progress", () => {
    expect(candleLimit(NOW, need({ minOpenTs: NOW - 3600 }))).toBe(66);
    expect(candleLimit(NOW, need({ lastCandleT: NOW - 100_000 }))).toBe(66);
  });
  it("asks only for what is missing after the last stored candle, never fewer than 2", () => {
    expect(candleLimit(NOW, need({ lastCandleT: NOW - 60 }))).toBe(2);
    expect(candleLimit(NOW, need({ lastCandleT: NOW - 180 }))).toBe(3);
  });
  it("never passes the API maximum of 1000", () => {
    const huge = need({ maxDurationSec: 1_000_000, minOpenTs: NOW - 900_000 });
    expect(candleLimit(NOW, huge)).toBe(1000);
  });
});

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
let deps: CandleDeps;

beforeEach(() => {
  source = new FakeSource();
  store = new FakeStore();
  silentLog.lines.length = 0;
  deps = { source, store, now: () => NOW, log: silentLog };
});

describe("runCandles", () => {
  it("makes one call per pool even when several markets share it, and stores the finished candles", async () => {
    addMarket(store, { id: "a", referencePool: "shared" });
    addMarket(store, { id: "b", referencePool: "shared", kBps: 5000, k: "1.5" });
    addMarket(store, { id: "c", referencePool: "other" });
    source.candlesByPool.set("shared", [
      candle(NOW - 120, "1.1"),
      candle(NOW - 60, "1.1"),
      candle(NOW, "1.1"),
    ]);
    const summary = await runCandles(deps);
    expect(source.calls.candles.sort()).toEqual(["other", "shared"]);
    expect(summary).toMatchObject({ pools: 2, calls: 2, stored: 2, errors: 0 });
    expect(store.candles.get("shared")?.map((c) => c.t)).toEqual([NOW - 120, NOW - 60]);
    expect(store.fetchedAt.get("shared")).toBe(NOW);
  });

  it("asks for the window candleLimit sizes, ending now", async () => {
    addMarket(store, { id: "a" });
    await runCandles(deps);
    expect(source.calls.candleWindows).toEqual([{ beforeTimestamp: NOW, limit: 36 }]);
  });

  it("fetches closed-but-unsettled markets too, and never settled ones", async () => {
    addMarket(store, { id: "a", state: "closed" });
    addMarket(store, { id: "b", state: "proposed" });
    addMarket(store, { id: "c", state: "under_review" });
    await runCandles(deps);
    expect(source.calls.candles).toEqual(["pool-a"]);
  });

  it("makes no call when nothing is open", async () => {
    await runCandles(deps);
    expect(source.calls.candles).toEqual([]);
  });

  it("reports pools, calls and stored candles in its summary", async () => {
    addMarket(store, { id: "a" });
    source.candlesByPool.set("pool-a", [candle(NOW - 60, "1")]);
    expect(await runCandles(deps)).toEqual({
      pools: 1,
      calls: 1,
      stored: 1,
      touched: 0,
      errors: 0,
    });
  });

  it("keeps going after one pool fails and does not mark that pool fetched", async () => {
    addMarket(store, { id: "a" });
    addMarket(store, { id: "b" });
    source.candleErrors.set("pool-a", new Error("503"));
    source.candlesByPool.set("pool-b", [candle(NOW - 60, "1")]);
    const summary = await runCandles(deps);
    expect(summary).toMatchObject({ errors: 1, stored: 1 });
    expect(store.fetchedAt.has("pool-a")).toBe(false);
    expect(store.fetchedAt.has("pool-b")).toBe(true);
  });

  it("rethrows a fatal error", async () => {
    addMarket(store);
    source.candleErrors.set("pool-m1", new Error("401"));
    await expect(runCandles({ ...deps, isFatal: () => true })).rejects.toThrow("401");
  });

  describe("touched label from stored candles", () => {
    it("sets touched_at from the first stored close at or above K", async () => {
      addMarket(store);
      source.candlesByPool.set("pool-m1", [
        candle(OPEN_TS + 60, "1.0"),
        candle(OPEN_TS + 600, "1.26"),
        candle(OPEN_TS + 660, "1.3"),
      ]);
      expect((await runCandles(deps)).touched).toBe(1);
      expect(store.markets[0]?.touchedAt).toBe(OPEN_TS + 600);
    });

    it("is not touched by a wick: high at or above K with a lower close", async () => {
      addMarket(store);
      source.candlesByPool.set("pool-m1", [candle(OPEN_TS + 600, "1.1", { h: "1.9" })]);
      await runCandles(deps);
      expect(store.markets[0]?.touchedAt).toBeNull();
    });

    it("ignores the candle still in progress", async () => {
      addMarket(store);
      source.candlesByPool.set("pool-m1", [candle(NOW, "1.5")]);
      await runCandles(deps);
      expect(store.markets[0]?.touchedAt).toBeNull();
    });

    it("never moves touched_at once set, even when an earlier candle shows up later", async () => {
      addMarket(store, { touchedAt: OPEN_TS + 900 });
      source.candlesByPool.set("pool-m1", [candle(OPEN_TS + 600, "1.3")]);
      await runCandles(deps);
      expect(store.markets[0]?.touchedAt).toBe(OPEN_TS + 900);
    });

    it("judges each market of a shared pool against its own K", async () => {
      addMarket(store, { id: "a", referencePool: "shared" });
      addMarket(store, { id: "b", referencePool: "shared", kBps: 5000, k: "1.5" });
      source.candlesByPool.set("shared", [candle(OPEN_TS + 600, "1.26")]);
      await runCandles(deps);
      expect(store.markets.map((m) => m.touchedAt)).toEqual([OPEN_TS + 600, null]);
    });

    it("uses candles stored by earlier cycles, not only this fetch", async () => {
      addMarket(store);
      await store.upsertCandles("pool-m1", [candle(OPEN_TS + 300, "1.4")], NOW - 60);
      await runCandles(deps);
      expect(store.markets[0]?.touchedAt).toBe(OPEN_TS + 300);
    });
  });
});
