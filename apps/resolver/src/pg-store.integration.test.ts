import { createDb, createTestDatabase, migrateDatabase, schema } from "@holyfake/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashCandles } from "./hash";
import { createPgStore } from "./pg-store";
import type { MarketDraft } from "./plan";
import type { NewMarkets } from "./store";
import { candle } from "./test-support";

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
    const open = (await store.listOpen()).find((x) => x.id === m!.id);
    expect(open?.touchedAt).toBe(OPEN_TS + 300);
    expect(await store.closeExpired(OPEN_TS + 3599)).toBe(0);
    expect(await store.closeExpired(OPEN_TS + 3600)).toBeGreaterThanOrEqual(1);
    expect((await store.listOpen()).some((x) => x.id === m!.id)).toBe(false);
  });
});
