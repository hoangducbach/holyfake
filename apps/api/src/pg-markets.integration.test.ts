import { createDb, createTestDatabase, migrateDatabase, schema } from "@holyfake/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPgMarketRepo } from "./pg-markets";

const adminUrl = process.env.TEST_DATABASE_URL;
const NOW = 1_800_000_000;

describe.skipIf(!adminUrl)("pg market repo against a real Postgres", () => {
  let drop = async () => {};
  let handle: ReturnType<typeof createDb>;

  beforeAll(async () => {
    const created = await createTestDatabase(adminUrl as string);
    drop = created.drop;
    await migrateDatabase(created.url);
    handle = createDb(created.url, { max: 2 });
  });

  afterAll(async () => {
    await handle.sql.end({ timeout: 5 });
    await drop();
  });

  it("lists open, unexpired markets soonest close first, with token fields and decimal strings", async () => {
    const repo = createPgMarketRepo(handle.db);
    const [token] = await handle.db
      .insert(schema.tokens)
      .values({ address: "tok", symbol: "TK", name: "Token", imageUrl: null })
      .returning();
    const base = {
      tokenId: token?.id as string,
      referencePool: "pool",
      p0: "0.000001234",
      k: "0.0000015425",
      p0DataHash: "h",
    };
    const row = (kBps: number, durationSec: number, openTs: number, over = {}) => ({
      ...base,
      kBps,
      durationSec,
      openTs,
      closeTs: openTs + durationSec,
      ...over,
    });
    await handle.db
      .insert(schema.markets)
      .values([
        row(2500, 14400, NOW - 100),
        row(5000, 3600, NOW - 100, { lastPrice: "0.000001300", priceUpdatedAt: NOW - 400 }),
        row(10000, 3600, NOW - 7200),
        row(2500, 3600, NOW - 7200, { state: "closed" }),
      ]);

    const listed = await repo.listOpen(NOW);
    expect(listed.map((m) => [m.kBps, m.durationSec])).toEqual([
      [5000, 3600],
      [2500, 14400],
    ]);
    expect(listed[0]).toMatchObject({
      tokenSymbol: "TK",
      p0: "0.000001234",
      lastPrice: "0.000001300",
      priceUpdatedAt: NOW - 400,
      state: "open",
    });
    const one = await repo.get(listed[0]?.id as string);
    expect(one?.id).toBe(listed[0]?.id);
    expect(await repo.get("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("lists markets that ended in the last 24 hours newest first, with settlement fields and proof hash", async () => {
    const repo = createPgMarketRepo(handle.db);
    const [token] = await handle.db
      .insert(schema.tokens)
      .values({ address: "tok-ended" })
      .returning();
    const row = (kBps: number, closeTs: number, over = {}) => ({
      tokenId: token?.id as string,
      referencePool: "pool-ended",
      p0: "1",
      k: "1.25",
      p0DataHash: "h",
      kBps,
      durationSec: 3600,
      openTs: closeTs - 3600,
      closeTs,
      ...over,
    });
    const inserted = await handle.db
      .insert(schema.markets)
      .values([
        row(2500, NOW - 10, { state: "closed" }),
        row(5000, NOW - 5000, {
          state: "proposed",
          outcome: "HOLD",
          settlePrice: "1.3",
          touched: true,
          held: true,
          proposedAt: NOW - 4800,
        }),
        row(10000, NOW - 90_000, { state: "finalized" }),
        row(2500, NOW + 500, { openTs: NOW - 3100 }),
      ])
      .returning();
    const proposed = inserted.find((m) => m.kBps === 5000);
    await handle.db
      .insert(schema.marketProofs)
      .values({ marketId: proposed?.id as string, json: '{"x":"1"}', sha256: "feed" });

    const ended = (await repo.listEnded(NOW)).filter((m) => m.referencePool === "pool-ended");
    expect(ended.map((m) => [m.kBps, m.state])).toEqual([
      [2500, "closed"],
      [5000, "proposed"],
    ]);
    expect(ended[1]).toMatchObject({
      outcome: "HOLD",
      settlePrice: "1.3",
      touched: true,
      held: true,
      proposedAt: NOW - 4800,
      proofSha256: "feed",
    });
    expect(ended[0]).toMatchObject({ outcome: null, proofSha256: null });
    expect(await repo.proof(proposed?.id as string)).toEqual({ json: '{"x":"1"}', sha256: "feed" });
    expect(await repo.proof(ended[0]?.id as string)).toBeNull();
    expect((await repo.get(proposed?.id as string))?.proofSha256).toBe("feed");
  });

  it("returns a pool's stored candles in [from, to) ascending, digits untouched", async () => {
    const repo = createPgMarketRepo(handle.db);
    const c = (t: number, close: string) => ({
      poolAddress: "pool-candles",
      t,
      o: "1",
      h: "2",
      l: "0.5",
      c: close,
      v: "1e-7",
    });
    await handle.db
      .insert(schema.poolCandles)
      .values([c(NOW + 60, "1.10"), c(NOW, "1.0"), c(NOW + 120, "9")]);
    await handle.db.insert(schema.poolCandles).values({ ...c(NOW, "7"), poolAddress: "other" });
    expect(await repo.candles("pool-candles", NOW, NOW + 120)).toEqual([
      { t: NOW, o: "1", h: "2", l: "0.5", c: "1.0", v: "1e-7" },
      { t: NOW + 60, o: "1", h: "2", l: "0.5", c: "1.10", v: "1e-7" },
    ]);
  });
});
