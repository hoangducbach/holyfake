import { createDb, createTestDatabase, migrateDatabase, schema } from "@holyfake/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPgTradeStore, type NewTrade } from "./pg-trades";

const adminUrl = process.env.TEST_DATABASE_URL;

const trade = (
  signature: string,
  index: number,
  slot: number,
  over: Partial<NewTrade> = {},
): NewTrade => ({
  signature,
  index,
  slot,
  ts: 1_800_000_000 + slot,
  wallet: "wallet",
  kind: "buy",
  outcome: "HOLD",
  tokensMicro: 2_500_000n,
  usdcMicro: 18_446_744_073_709_551_615n,
  feeMicro: 12_345n,
  ...over,
});

describe.skipIf(!adminUrl)("pg trade store against a real Postgres", () => {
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

  it("stores each trade once, moves the cursor, and lists newest first", async () => {
    const [token] = await handle.db
      .insert(schema.tokens)
      .values({ address: "tok", symbol: "TK", name: "Token", imageUrl: null })
      .returning();
    const [market] = await handle.db
      .insert(schema.markets)
      .values({
        tokenId: token?.id as string,
        referencePool: "pool",
        p0: "1",
        k: "1.25",
        kBps: 2500,
        durationSec: 3600,
        openTs: 1_800_000_000,
        closeTs: 1_800_003_600,
        p0DataHash: "h",
      })
      .returning();
    const id = market?.id as string;
    const store = createPgTradeStore(handle.db);

    expect(await store.cursor(id)).toBeNull();
    const first = await store.save(
      id,
      [
        trade("a", 0, 10),
        trade("a", 1, 10, { kind: "mint_set", outcome: null }),
        trade("b", 0, 11, { kind: "sell", outcome: "FAKE" }),
      ],
      "b",
    );
    expect(first.map((t) => `${t.signature}#${t.index}`)).toEqual(["a#0", "a#1", "b#0"]);
    expect(first[0]).toMatchObject({
      tokens: "2.500000",
      usdc: "18446744073709.551615",
      fee: "0.012345",
    });
    expect(await store.cursor(id)).toBe("b");

    // Read again (a retried scan): only the trade not stored before comes back.
    const second = await store.save(id, [trade("b", 0, 11), trade("c", 0, 12)], "c");
    expect(second.map((t) => t.signature)).toEqual(["c"]);
    expect(await store.cursor(id)).toBe("c");
    expect(await store.save(id, [], "d")).toEqual([]);
    expect(await store.cursor(id)).toBe("d");

    const latest = await store.latest(id, 3);
    expect(latest.map((t) => `${t.signature}#${t.index}`)).toEqual(["c#0", "b#0", "a#1"]);
    expect(latest[1]).toMatchObject({ kind: "sell", outcome: "FAKE", ts: 1_800_000_011 });
    expect(latest[2]).toMatchObject({ kind: "mint_set", outcome: null });
  });
});
