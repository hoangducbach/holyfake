import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createTestDatabase, migrateDatabase, schema } from "./index";

const adminUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!adminUrl)("schema against a real Postgres", () => {
  let url = "";
  let drop = async () => {};
  let handle: ReturnType<typeof createDb>;

  beforeAll(async () => {
    const created = await createTestDatabase(adminUrl as string);
    url = created.url;
    drop = created.drop;
    await migrateDatabase(url);
    handle = createDb(url, { max: 2 });
  });

  afterAll(async () => {
    await handle.sql.end({ timeout: 5 });
    await drop();
  });

  const market = (tokenId: string, over: Partial<typeof schema.markets.$inferInsert> = {}) => ({
    tokenId,
    referencePool: "pool",
    p0: "0.001",
    k: "0.00125",
    kBps: 2500,
    durationSec: 3600,
    openTs: 1_800_000_060,
    closeTs: 1_800_003_660,
    p0DataHash: "h",
    ...over,
  });

  async function newToken(address: string) {
    const [token] = await handle.db.insert(schema.tokens).values({ address }).returning();
    return token?.id as string;
  }

  it("applies migrations again, and concurrently, without error", async () => {
    await migrateDatabase(url);
    await Promise.all([migrateDatabase(url), migrateDatabase(url), migrateDatabase(url)]);
  });

  it("keeps one market per (token, K, duration, open_ts) when the same insert runs twice", async () => {
    const tokenId = await newToken("tok-a");
    const insert = () =>
      handle.db.insert(schema.markets).values(market(tokenId)).onConflictDoNothing().returning();
    expect(await insert()).toHaveLength(1);
    expect(await insert()).toHaveLength(0);
    const rows = await handle.db
      .select()
      .from(schema.markets)
      .where(eq(schema.markets.tokenId, tokenId));
    expect(rows).toHaveLength(1);
  });

  it("allows only one open market per (token, K, duration), even at a later open_ts", async () => {
    const tokenId = await newToken("tok-b");
    await handle.db.insert(schema.markets).values(market(tokenId));
    const later = market(tokenId, { openTs: 1_800_000_120, closeTs: 1_800_003_720 });
    expect(
      await handle.db.insert(schema.markets).values(later).onConflictDoNothing().returning(),
    ).toHaveLength(0);

    await handle.db
      .update(schema.markets)
      .set({ state: "closed" })
      .where(and(eq(schema.markets.tokenId, tokenId), eq(schema.markets.state, "open")));
    expect(
      await handle.db.insert(schema.markets).values(later).onConflictDoNothing().returning(),
    ).toHaveLength(1);
  });

  it("rejects a close_ts that is not open_ts + duration", async () => {
    const tokenId = await newToken("tok-c");
    await expect(
      handle.db.insert(schema.markets).values(market(tokenId, { closeTs: 1_800_000_061 })),
    ).rejects.toThrow();
  });

  it("stores prices as exact decimal strings", async () => {
    const tokenId = await newToken("tok-d");
    const [row] = await handle.db
      .insert(schema.markets)
      .values(market(tokenId, { p0: "0.000000123456789012345678", lastPrice: "0.1" }))
      .returning();
    expect(row?.p0).toBe("0.000000123456789012345678");
    expect(row?.lastPrice).toBe("0.1");
  });
});
