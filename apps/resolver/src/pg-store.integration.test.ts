import { config } from "@holyfake/config";
import { createDb, createTestDatabase, eq, migrateDatabase, schema } from "@holyfake/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { noopChainGateway } from "./chain";
import { hashCandles } from "./hash";
import { createPgStore } from "./pg-store";
import type { MarketDraft } from "./plan";
import { runSettle } from "./settle-job";
import type { NewMarkets } from "./store";
import { candle, silentLog } from "./test-support";

const adminUrl = process.env.TEST_DATABASE_URL;
const OPEN_TS = 1_800_000_060;

function drafts(): MarketDraft[] {
  return [2500, 5000, 10000].flatMap((kBps) =>
    [3600, 14400].map((durationSec) => ({
      kBps,
      durationSec,
      openTs: OPEN_TS,
      closeTs: OPEN_TS + durationSec,
      k: String(kBps),
    })),
  );
}

function newMarkets(tokenAddress: string, over: Partial<NewMarkets> = {}): NewMarkets {
  const candles = [1, 2, 3].map((i) => candle(OPEN_TS - 60 * i, "0.001"));
  return {
    tokenAddress,
    referencePool: `${tokenAddress}-pool`,
    p0: "0.001",
    p0DataHash: hashCandles(candles),
    candles,
    drafts: drafts(),
    ...over,
  };
}

describe.skipIf(!adminUrl)("pg store against a real Postgres", () => {
  let drop = async () => {};
  let handle: ReturnType<typeof createDb>;
  let store: ReturnType<typeof createPgStore>;

  beforeAll(async () => {
    const created = await createTestDatabase(adminUrl as string);
    drop = created.drop;
    await migrateDatabase(created.url);
    handle = createDb(created.url, { max: 4 });
    store = createPgStore(handle.db);
  });

  afterAll(async () => {
    await handle.sql.end({ timeout: 5 });
    await drop();
  });

  const save = (address: string) =>
    store.saveToken({
      address,
      symbol: "S",
      name: "N",
      imageUrl: null,
      safety: { mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown" },
      safetyFetchedAt: 1,
    });

  it("caches token info and refreshes it on a second save", async () => {
    await save("tok-cache");
    await store.saveToken({ ...(await store.getToken("tok-cache"))!, symbol: "NEW" });
    expect((await store.getToken("tok-cache"))?.symbol).toBe("NEW");
    expect(await store.getToken("unknown")).toBeNull();
  });

  it("inserts six markets with their candle evidence, then nothing when the same run repeats", async () => {
    await save("tok-a");
    const first = await store.insertMarkets(newMarkets("tok-a"), 20);
    expect(first).toHaveLength(6);
    const again = await store.insertMarkets(newMarkets("tok-a"), 20);
    expect(again).toHaveLength(0);
    const candleRows = await handle.db.select().from(schema.marketCandles);
    expect(candleRows).toHaveLength(18);
    expect((await store.openMarkets()).keys).toHaveLength(6);
  });

  it("runs two concurrent inserts for one token and keeps six markets", async () => {
    await save("tok-race");
    const results = await Promise.all([
      store.insertMarkets(newMarkets("tok-race"), 20),
      store.insertMarkets(newMarkets("tok-race"), 20),
    ]);
    expect(results.flat()).toHaveLength(6);
  });

  it("never lets open markets pass the cap, even for concurrent inserts", async () => {
    const before = (await store.openMarkets()).count;
    for (const t of ["c1", "c2", "c3", "c4"]) await save(t);
    await Promise.all(
      ["c1", "c2", "c3", "c4"].map((t) => store.insertMarkets(newMarkets(t), before + 10)),
    );
    expect((await store.openMarkets()).count).toBe(before + 10);
  });

  const row = async (id: string) =>
    (await handle.db.select().from(schema.markets).where(eq(schema.markets.id, id)))[0]!;

  it("closes expired markets, prices open ones, and sets touched_at once", async () => {
    await save("tok-life");
    const [m] = await store.insertMarkets(
      newMarkets("tok-life", {
        drafts: [
          { kBps: 2500, durationSec: 3600, openTs: OPEN_TS, closeTs: OPEN_TS + 3600, k: "0.00125" },
        ],
      }),
      1000,
    );
    await store.setPrice("tok-life-pool", "0.00119", OPEN_TS + 100);
    await store.setTouchedAt(m!.id, OPEN_TS + 300);
    await store.setTouchedAt(m!.id, OPEN_TS + 900);
    expect((await row(m!.id)).touchedAt).toBe(OPEN_TS + 300);
    expect(await store.closeExpired(OPEN_TS + 3599)).toBe(0);
    expect(await store.closeExpired(OPEN_TS + 3600)).toBeGreaterThanOrEqual(1);
    expect((await store.listOpen()).some((x) => x.id === m!.id)).toBe(false);
  });

  describe("candles and settlement", () => {
    const CLOSE = OPEN_TS + 3600;
    const hour = (price: string, over: Record<number, string> = {}) =>
      Array.from({ length: 60 }, (_, n) => candle(OPEN_TS + n * 60, over[n] ?? price));

    async function oneMarket(token: string) {
      await save(token);
      const [m] = await store.insertMarkets(
        newMarkets(token, {
          drafts: [{ kBps: 2500, durationSec: 3600, openTs: OPEN_TS, closeTs: CLOSE, k: "1.25" }],
          p0: "1",
        }),
        1000,
      );
      return m!;
    }

    it("upserts candles per pool, keeping the text digits, and records the fetch time", async () => {
      const m = await oneMarket("tok-c1");
      const pool = m.referencePool;
      await store.upsertCandles(pool, [candle(OPEN_TS, "0.000001230", { v: "1e-7" })], 100);
      await store.upsertCandles(pool, [candle(OPEN_TS, "0.5"), candle(OPEN_TS + 60, "0.6")], 160);
      const stored = await store.candlesBetween(pool, OPEN_TS, OPEN_TS + 120);
      expect(stored.map((c) => [c.t, c.c])).toEqual([
        [OPEN_TS, "0.5"],
        [OPEN_TS + 60, "0.6"],
      ]);
      expect(await store.candlesBetween(pool, OPEN_TS + 60, OPEN_TS + 120)).toHaveLength(1);
      expect(await store.poolFetchedAt(pool)).toBe(160);
      expect(await store.poolFetchedAt("never")).toBeNull();
      await store.upsertCandles(pool, [candle(OPEN_TS + 9, "1", { c: "1.10", v: "1e-7" })], 170);
      const [digits] = await store.candlesBetween(pool, OPEN_TS + 9, OPEN_TS + 10);
      expect(digits).toMatchObject({ c: "1.10", v: "1e-7" });
    });

    it("lists each pool once with its earliest open, longest duration and last stored candle", async () => {
      const m = await oneMarket("tok-c2");
      await store.upsertCandles(
        m.referencePool,
        [candle(OPEN_TS, "1"), candle(OPEN_TS + 60, "1")],
        1,
      );
      const pools = await store.listCandlePools();
      expect(pools.filter((p) => p.pool === m.referencePool)).toEqual([
        {
          pool: m.referencePool,
          minOpenTs: OPEN_TS,
          maxDurationSec: 3600,
          lastCandleT: OPEN_TS + 60,
        },
      ]);
    });

    it("stops listing a pool once its market is settled, and lists only untouched markets", async () => {
      const m = await oneMarket("tok-c3");
      expect((await store.untouchedMarkets(m.referencePool)).map((x) => x.id)).toEqual([m.id]);
      await store.setTouchedAt(m.id, OPEN_TS + 60);
      expect(await store.untouchedMarkets(m.referencePool)).toEqual([]);
      await store.saveReview(m.id, "candle_gap");
      expect((await store.listCandlePools()).some((p) => p.pool === m.referencePool)).toBe(false);
    });

    it("proposes once: stores result, proof and touched_at, and refuses a second write", async () => {
      const m = await oneMarket("tok-s1");
      const proposal = {
        outcome: "FAKE" as const,
        settlePrice: "1.01",
        touched: true,
        held: false,
        touchedAt: OPEN_TS + 600,
        proposedAt: CLOSE + 130,
        proof: { json: '{"a":"1"}', sha256: "abc" },
      };
      expect((await store.listDue(CLOSE + 119, 120)).some((d) => d.id === m.id)).toBe(false);
      expect((await store.listDue(CLOSE + 120, 120)).find((d) => d.id === m.id)).toMatchObject({
        tokenAddress: "tok-s1",
        p0: "1",
        k: "1.25",
      });
      expect(await store.saveProposal(m.id, proposal)).toBe(true);
      expect(
        await store.saveProposal(m.id, {
          ...proposal,
          outcome: "HOLD",
          proof: { json: "other", sha256: "zzz" },
        }),
      ).toBe(false);
      expect(await store.saveReview(m.id, "candle_gap")).toBe(false);
      expect(await row(m.id)).toMatchObject({
        state: "proposed",
        outcome: "FAKE",
        settlePrice: "1.01",
        touched: true,
        held: false,
        proposedAt: CLOSE + 130,
        touchedAt: OPEN_TS + 600,
        reviewReason: null,
      });
      const proofs = await handle.db
        .select()
        .from(schema.marketProofs)
        .where(eq(schema.marketProofs.marketId, m.id));
      expect(proofs).toHaveLength(1);
      expect(proofs[0]).toMatchObject({ json: '{"a":"1"}', sha256: "abc" });
      expect((await store.listDue(CLOSE + 9999, 120)).some((d) => d.id === m.id)).toBe(false);
    });

    it("keeps an existing touched_at when proposing", async () => {
      const m = await oneMarket("tok-s2");
      await store.setTouchedAt(m.id, OPEN_TS + 100);
      await store.saveProposal(m.id, {
        outcome: "FAKE",
        settlePrice: "1",
        touched: true,
        held: false,
        touchedAt: OPEN_TS + 600,
        proposedAt: CLOSE + 130,
        proof: { json: "{}", sha256: "x" },
      });
      expect((await row(m.id)).touchedAt).toBe(OPEN_TS + 100);
    });

    it("moves a market to under_review with its reason, once", async () => {
      const m = await oneMarket("tok-s3");
      expect(await store.saveReview(m.id, "candle_fetch_failed")).toBe(true);
      expect(await store.saveReview(m.id, "candle_gap")).toBe(false);
      expect(await row(m.id)).toMatchObject({
        state: "under_review",
        reviewReason: "candle_fetch_failed",
        outcome: null,
      });
    });

    it("finalizes proposed markets exactly when the challenge period is over", async () => {
      const m = await oneMarket("tok-s4");
      await store.saveProposal(m.id, {
        outcome: "MISS",
        settlePrice: "1",
        touched: false,
        held: false,
        touchedAt: null,
        proposedAt: 5000,
        proof: { json: "{}", sha256: "x" },
      });
      expect(await store.finalizeDue(5299, 300)).toBe(0);
      expect((await row(m.id)).state).toBe("proposed");
      expect(await store.finalizeDue(5300, 300)).toBeGreaterThanOrEqual(1);
      expect((await row(m.id)).state).toBe("finalized");
      expect(await store.finalizeDue(9999, 300)).toBe(0);
    });

    it("runs the whole settle job against Postgres and is stable on a second run", async () => {
      const m = await oneMarket("tok-s5");
      await store.upsertCandles(m.referencePool, hour("1", { 30: "1.3" }), CLOSE + 30);
      const deps = {
        store,
        chain: noopChainGateway,
        now: () => CLOSE + 150,
        log: silentLog,
        rules: config.settle,
      };
      await runSettle(deps);
      const after = await row(m.id);
      expect(after).toMatchObject({
        state: "proposed",
        outcome: "FAKE",
        touchedAt: OPEN_TS + 1800,
      });
      const proofRows = () =>
        handle.db.select().from(schema.marketProofs).where(eq(schema.marketProofs.marketId, m.id));
      const [proof] = await proofRows();
      await runSettle({ ...deps, now: () => CLOSE + 160 });
      expect(await row(m.id)).toEqual(after);
      expect(await proofRows()).toEqual([proof]);
    });
  });
});
