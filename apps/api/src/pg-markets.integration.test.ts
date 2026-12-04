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
});
