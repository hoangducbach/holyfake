import { createHash } from "node:crypto";
import { config } from "@holyfake/config";
import type { Candle } from "@holyfake/core";
import { beforeEach, describe, expect, it } from "vitest";
import { FakeChain, FakeStore, fakeMarket } from "./fakes";
import {
  buildSettleProof,
  FETCH_FAILURE_REVIEW_SEC,
  readiness,
  runSettle,
  type SettleDeps,
} from "./settle-job";
import { candle, NOW, silentLog } from "./test-support";

const CLOSE_TS = NOW - 200;
const OPEN_TS = CLOSE_TS - 3600;
const POOL = "pool-1";

/** One candle per minute of the period, at `price`; `override` replaces chosen minutes by index. */
function period(price: string, override: Record<number, string> = {}): Candle[] {
  return Array.from({ length: 60 }, (_, n) => candle(OPEN_TS + n * 60, override[n] ?? price));
}

let store: FakeStore;
let chain: FakeChain;
let deps: SettleDeps;

function addMarket(over: Partial<(typeof store.markets)[number]> = {}) {
  store.markets.push(
    fakeMarket({
      referencePool: POOL,
      openTs: OPEN_TS,
      closeTs: CLOSE_TS,
      state: "closed",
      ...over,
    }),
  );
}

/** Stores candles as the candle job would, fetched at `fetchedAt` (default: after close). */
const stored = (candles: Candle[], fetchedAt = CLOSE_TS + 30) =>
  store.upsertCandles(POOL, candles, fetchedAt);

beforeEach(() => {
  store = new FakeStore();
  chain = new FakeChain();
  silentLog.lines.length = 0;
  deps = { store, chain, now: () => NOW, log: silentLog, rules: config.settle };
});

describe("readiness", () => {
  const closeTs = 1000;
  it("computes once the pool was fetched at or after close_ts", () => {
    expect(readiness({ fetchedAt: closeTs, closeTs, now: closeTs + 120 })).toBe("compute");
  });
  it("waits while the last fetch is from before close_ts", () => {
    expect(readiness({ fetchedAt: closeTs - 1, closeTs, now: closeTs + 120 })).toBe("wait");
    expect(readiness({ fetchedAt: null, closeTs, now: closeTs + 120 })).toBe("wait");
  });
  it("gives up exactly 30 minutes after close_ts", () => {
    const at = closeTs + FETCH_FAILURE_REVIEW_SEC;
    expect(readiness({ fetchedAt: null, closeTs, now: at - 1 })).toBe("wait");
    expect(readiness({ fetchedAt: null, closeTs, now: at })).toBe("fetch_failed");
    expect(readiness({ fetchedAt: closeTs - 5, closeTs, now: at })).toBe("fetch_failed");
  });
  it("still computes from a fetch after close_ts when it is older than 30 minutes", () => {
    expect(readiness({ fetchedAt: closeTs + 5, closeTs, now: closeTs + 99_999 })).toBe("compute");
  });
});

describe("runSettle", () => {
  it("proposes MISS with the settle price, touched and held, and stores the proof", async () => {
    addMarket();
    await stored(period("1"));
    const summary = await runSettle(deps);
    expect(summary).toMatchObject({ due: 1, proposed: 1, reviewed: 0, errors: 0 });
    expect(store.markets[0]).toMatchObject({
      state: "proposed",
      outcome: "MISS",
      settlePrice: "1",
      touched: false,
      held: false,
      proposedAt: NOW,
      reviewReason: null,
    });
    expect(store.proofs.size).toBe(1);
  });

  it("proposes HOLD when K was touched and the settle price is at or above K", async () => {
    addMarket();
    await stored(period("1", { 30: "1.3", 55: "1.3", 56: "1.3", 57: "1.3", 58: "1.3", 59: "1.3" }));
    await runSettle(deps);
    expect(store.markets[0]).toMatchObject({
      outcome: "HOLD",
      settlePrice: "1.3",
      touched: true,
      held: true,
      touchedAt: OPEN_TS + 30 * 60,
    });
  });

  it("proposes FAKE when K was touched and the settle price is below K", async () => {
    addMarket();
    await stored(period("1", { 30: "1.3" }));
    await runSettle(deps);
    expect(store.markets[0]).toMatchObject({ outcome: "FAKE", touched: true, held: false });
  });

  it("does not move a touched_at the candle job already set", async () => {
    addMarket({ touchedAt: OPEN_TS + 100 });
    await stored(period("1", { 30: "1.3" }));
    await runSettle(deps);
    expect(store.markets[0]?.touchedAt).toBe(OPEN_TS + 100);
  });

  it("settles a market still marked open once its deadline plus the delay has passed", async () => {
    addMarket({ state: "open" });
    await stored(period("1"));
    await runSettle(deps);
    expect(store.markets[0]?.state).toBe("proposed");
  });

  it("leaves a market alone until close_ts + 120 s", async () => {
    addMarket({ closeTs: NOW - 119, openTs: NOW - 3719 });
    await runSettle(deps);
    expect(store.markets[0]?.state).toBe("closed");
  });

  it("waits while no fetch after close_ts has happened", async () => {
    addMarket();
    await stored(period("1"), CLOSE_TS - 10);
    const summary = await runSettle(deps);
    expect(summary).toMatchObject({ due: 1, waiting: 1, proposed: 0 });
    expect(store.markets[0]?.state).toBe("closed");
  });

  it("puts the market under review when the fetch has been failing for 30 minutes after close", async () => {
    addMarket();
    await stored(period("1"), CLOSE_TS - 10);
    const summary = await runSettle({ ...deps, now: () => CLOSE_TS + FETCH_FAILURE_REVIEW_SEC });
    expect(summary.reviewed).toBe(1);
    expect(store.markets[0]).toMatchObject({
      state: "under_review",
      reviewReason: "candle_fetch_failed",
    });
    expect(store.proofs.size).toBe(0);
    expect(chain.flagged).toEqual([{ marketId: "m1", reason: "candle_fetch_failed" }]);
  });

  it("puts the market under review on a 10 minute candle gap", async () => {
    addMarket();
    await stored(period("1").filter((c) => c.t < OPEN_TS + 20 * 60 || c.t >= OPEN_TS + 31 * 60));
    await runSettle(deps);
    expect(store.markets[0]).toMatchObject({ state: "under_review", reviewReason: "candle_gap" });
  });

  it("puts the market under review when the last 5 minutes have too few candles", async () => {
    addMarket();
    await stored(period("1").filter((c) => c.t < OPEN_TS + 56 * 60 || c.t > OPEN_TS + 58 * 60));
    await runSettle(deps);
    expect(store.markets[0]).toMatchObject({
      state: "under_review",
      reviewReason: "settle_price_unavailable",
    });
  });

  it("running twice changes no stored result or proof and proposes on chain once", async () => {
    addMarket();
    await stored(period("1", { 30: "1.3" }));
    await runSettle(deps);
    const snapshot = JSON.stringify([store.markets, [...store.proofs]]);
    await stored(period("9"), CLOSE_TS + 90);
    const second = await runSettle({ ...deps, now: () => NOW + 10 });
    expect(second).toMatchObject({ due: 0, proposed: 0 });
    expect(JSON.stringify([store.markets, [...store.proofs]])).toBe(snapshot);
    expect(chain.proposed).toHaveLength(1);
  });

  it("only uses candles inside [open_ts, close_ts)", async () => {
    addMarket();
    await stored([
      ...period("1"),
      candle(OPEN_TS - 60, "5"),
      candle(CLOSE_TS, "5"),
      candle(CLOSE_TS + 60, "5"),
    ]);
    await runSettle(deps);
    expect(store.markets[0]).toMatchObject({ outcome: "MISS", settlePrice: "1" });
  });

  it("hands the outcome and the proof hash to the chain gateway", async () => {
    addMarket();
    await stored(period("1"));
    await runSettle(deps);
    expect(chain.proposed).toEqual([
      {
        marketId: "m1",
        outcome: "MISS",
        settlePrice: "1",
        proofSha256: store.proofs.get("m1")?.sha256,
      },
    ]);
  });

  it("keeps the stored result when the chain call fails", async () => {
    addMarket();
    await stored(period("1"));
    chain.proposeOutcome = async () => {
      throw new Error("rpc down");
    };
    const summary = await runSettle(deps);
    expect(summary).toMatchObject({ proposed: 1, errors: 1 });
    expect(store.markets[0]?.state).toBe("proposed");
  });

  describe("proof", () => {
    it("is canonical JSON whose sha256 matches, holding the candles and the result", async () => {
      addMarket();
      await stored(period("1", { 30: "1.3" }));
      await runSettle(deps);
      const proof = store.proofs.get("m1");
      expect(
        createHash("sha256")
          .update(proof?.json ?? "", "utf8")
          .digest("hex"),
      ).toBe(proof?.sha256);
      const body = JSON.parse(proof?.json ?? "");
      expect(body).toMatchObject({
        pool: POOL,
        open_ts: String(OPEN_TS),
        close_ts: String(CLOSE_TS),
        p0: "1",
        k: "1.25",
        s: "1",
        touched: true,
        held: false,
        outcome: "FAKE",
      });
      expect(body.candles).toHaveLength(60);
      expect(body.source.attribution).toBe("Data by CoinGecko API");
      expect(body.source.fetched_at).toBe(String(CLOSE_TS + 30));
    });

    it("buildSettleProof is deterministic", () => {
      const market = {
        id: "m1",
        tokenAddress: "tok",
        referencePool: POOL,
        p0: "1",
        k: "1.25",
        kBps: 2500,
        durationSec: 3600,
        openTs: OPEN_TS,
        closeTs: CLOSE_TS,
      };
      const result = {
        status: "resolved" as const,
        outcome: "MISS" as const,
        settlePrice: "1",
        touched: false,
        held: false,
        touchedAt: null,
      };
      const a = buildSettleProof(market, result, period("1"), 5);
      const b = buildSettleProof(market, result, [...period("1")].reverse(), 5);
      expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(b).toEqual(a);
    });
  });

  describe("finalization", () => {
    it("finalizes a proposed market once the challenge period has passed", async () => {
      addMarket({ state: "proposed", proposedAt: NOW - config.settle.challengePeriodSec });
      const summary = await runSettle(deps);
      expect(summary.finalized).toBe(1);
      expect(store.markets[0]?.state).toBe("finalized");
    });

    it("keeps it proposed one second earlier", async () => {
      addMarket({ state: "proposed", proposedAt: NOW - config.settle.challengePeriodSec + 1 });
      await runSettle(deps);
      expect(store.markets[0]?.state).toBe("proposed");
    });

    it("does not finalize a market under review", async () => {
      addMarket({ state: "under_review", proposedAt: null });
      await runSettle(deps);
      expect(store.markets[0]?.state).toBe("under_review");
    });
  });
});
