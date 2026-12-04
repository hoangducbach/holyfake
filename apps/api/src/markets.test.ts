import { config } from "@holyfake/config";
import { type Candle, candleListSchema, marketListSchema, marketSchema } from "@holyfake/core";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import type { MarketRepo, MarketRow } from "./markets";
import { placeholderOutcomePrices } from "./outcome-prices";

const NOW = 1_800_000_000;
const webOrigin = "http://localhost:3000";
const ID_A = "0b8f1c1e-2c1a-4f0e-9d51-0a8f3d6a1111";
const ID_B = "7d2f9a55-9a1b-4c70-8f3e-5f6b0c2d2222";

function row(over: Partial<MarketRow> = {}): MarketRow {
  return {
    id: ID_A,
    onchainAddress: null,
    tokenAddress: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
    tokenSymbol: "QI",
    tokenName: "Quantum Inu",
    tokenImageUrl: "https://img/qi.png",
    referencePool: "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
    p0: "0.001",
    k: "0.00125",
    kBps: 2500,
    durationSec: 3600,
    openTs: NOW - 600,
    closeTs: NOW + 3000,
    state: "open",
    touchedAt: null,
    lastPrice: "0.00104",
    priceUpdatedAt: NOW - 20,
    outcome: null,
    settlePrice: null,
    touched: null,
    held: null,
    proposedAt: null,
    reviewReason: null,
    proofSha256: null,
    ...over,
  };
}

type Extras = {
  ended?: MarketRow[];
  candles?: Candle[];
  proof?: { json: string; sha256: string } | null;
};

function appWith(rows: MarketRow[], extras: Extras = {}) {
  const repo: MarketRepo = {
    listOpen: vi.fn(async () => rows),
    get: vi.fn(async (id: string) => rows.find((r) => r.id === id) ?? null),
    listEnded: vi.fn(async () => extras.ended ?? []),
    candles: vi.fn(async () => extras.candles ?? []),
    proof: vi.fn(async () => extras.proof ?? null),
  };
  const app = createApp({ checkDb: async () => {}, webOrigin, markets: repo, now: () => NOW });
  return { app, repo };
}

describe("GET /markets", () => {
  it("lists open markets with token, K level, duration, time left and prices (AC1)", async () => {
    const { app, repo } = appWith([row()]);
    const res = await app.request("/markets");
    expect(res.status).toBe(200);
    const body = marketListSchema.parse(await res.json());
    expect(repo.listOpen).toHaveBeenCalledWith(NOW);
    expect(body.serverTime).toBe(NOW);
    expect(body.markets).toHaveLength(1);
    expect(body.markets[0]).toEqual({
      id: ID_A,
      token: {
        address: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
        symbol: "QI",
        name: "Quantum Inu",
        imageUrl: "https://img/qi.png",
      },
      referencePool: "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
      p0: "0.001",
      k: "0.00125",
      kBps: 2500,
      durationSec: 3600,
      openTs: NOW - 600,
      closeTs: NOW + 3000,
      timeLeftSec: 3000,
      state: "open",
      touchedAt: null,
      lastPrice: "0.00104",
      priceUpdatedAt: NOW - 20,
      outcome: null,
      settlePrice: null,
      touched: null,
      held: null,
      proposedAt: null,
      claimableAt: null,
      reviewReason: null,
      proofSha256: null,
      proofUrl: null,
      outcomePrices: { miss: "0.3333", hold: "0.3333", fake: "0.3334" },
      dumpChance: expect.stringMatching(/^0\.5000/),
      attribution: { text: "Data by CoinGecko API", url: "https://www.coingecko.com/en/api" },
      onchainAddress: null,
      mints: null,
      programId: null,
      usdcMint: null,
      liquidityB: null,
      feeBps: null,
      q: null,
    });
  });

  it("sorts soonest close first", async () => {
    const { app } = appWith([
      row({ id: ID_A, closeTs: NOW + 3000 }),
      row({ id: ID_B, closeTs: NOW + 100 }),
    ]);
    const body = marketListSchema.parse(await (await app.request("/markets")).json());
    expect(body.markets.map((m) => m.id)).toEqual([ID_B, ID_A]);
  });

  it("returns an empty list when nothing is open", async () => {
    const { app } = appWith([]);
    const res = await app.request("/markets");
    expect(res.status).toBe(200);
    expect(marketListSchema.parse(await res.json()).markets).toEqual([]);
  });

  it("still returns the old price with the time it was last updated when no fresh price arrived (AC20)", async () => {
    const { app } = appWith([row({ lastPrice: "0.00101", priceUpdatedAt: NOW - 3 * 60 })]);
    const [market] = marketListSchema.parse(await (await app.request("/markets")).json()).markets;
    expect(market?.lastPrice).toBe("0.00101");
    expect(market?.priceUpdatedAt).toBe(NOW - 180);
  });

  it("returns null price fields before the first price arrives", async () => {
    const { app } = appWith([row({ lastPrice: null, priceUpdatedAt: null })]);
    const [market] = marketListSchema.parse(await (await app.request("/markets")).json()).markets;
    expect(market?.lastPrice).toBeNull();
    expect(market?.priceUpdatedAt).toBeNull();
  });

  it("returns the touched time once the market touched", async () => {
    const { app } = appWith([row({ touchedAt: NOW - 120 })]);
    const [market] = marketListSchema.parse(await (await app.request("/markets")).json()).markets;
    expect(market?.touchedAt).toBe(NOW - 120);
  });

  it("returns token fields as null when CoinGecko gave none", async () => {
    const { app } = appWith([row({ tokenSymbol: null, tokenName: null, tokenImageUrl: null })]);
    const [market] = marketListSchema.parse(await (await app.request("/markets")).json()).markets;
    expect(market?.token).toEqual({
      address: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
      symbol: null,
      name: null,
      imageUrl: null,
    });
  });

  it("never reports negative time left", async () => {
    const { app } = appWith([row({ closeTs: NOW - 5 })]);
    const [market] = marketListSchema.parse(await (await app.request("/markets")).json()).markets;
    expect(market?.timeLeftSec).toBe(0);
  });

  it("sends the CORS header for the web origin", async () => {
    const { app } = appWith([]);
    const res = await app.request("/markets", { headers: { Origin: webOrigin } });
    expect(res.headers.get("access-control-allow-origin")).toBe(webOrigin);
  });
});

describe("GET /markets/:id", () => {
  it("returns one market", async () => {
    const { app } = appWith([row()]);
    const res = await app.request(`/markets/${ID_A}`);
    expect(res.status).toBe(200);
    expect(marketSchema.parse(await res.json()).id).toBe(ID_A);
  });

  it("returns a closed market too", async () => {
    const { app } = appWith([row({ state: "closed", closeTs: NOW - 10 })]);
    const res = await app.request(`/markets/${ID_A}`);
    expect(res.status).toBe(200);
    expect(marketSchema.parse(await res.json()).state).toBe("closed");
  });

  it("answers 404 not_found for an unknown id", async () => {
    const { app } = appWith([row()]);
    const res = await app.request(`/markets/${ID_B}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("answers 400 invalid_id for an id that is not a uuid, without asking the database", async () => {
    const { app, repo } = appWith([row()]);
    const res = await app.request("/markets/not-a-uuid");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_id" });
    expect(repo.get).not.toHaveBeenCalled();
  });
});

describe("settlement fields", () => {
  const proposed = {
    state: "proposed" as const,
    outcome: "FAKE" as const,
    settlePrice: "1.01",
    touched: true,
    held: false,
    proposedAt: NOW - 100,
    proofSha256: "ab".repeat(32),
  };

  it("serves the outcome, settle price, claimable time and proof link once proposed", async () => {
    const { app } = appWith([row({ ...proposed, closeTs: NOW - 200 })]);
    const res = await app.request(`/markets/${ID_A}`);
    expect(marketSchema.parse(await res.json())).toMatchObject({
      state: "proposed",
      outcome: "FAKE",
      settlePrice: "1.01",
      touched: true,
      held: false,
      proposedAt: NOW - 100,
      claimableAt: NOW - 100 + config.settle.challengePeriodSec,
      reviewReason: null,
      proofSha256: "ab".repeat(32),
      proofUrl: `/markets/${ID_A}/proof`,
    });
  });

  it("serves the review reason and no outcome for a market under review", async () => {
    const { app } = appWith([row({ state: "under_review", reviewReason: "candle_gap" })]);
    const body = marketSchema.parse(await (await app.request(`/markets/${ID_A}`)).json());
    expect(body).toMatchObject({
      outcome: null,
      claimableAt: null,
      reviewReason: "candle_gap",
      proofUrl: null,
    });
  });
});

describe("GET /markets?state=ended", () => {
  it("lists recently ended markets newest first and does not ask for open ones", async () => {
    const older = row({ id: ID_A, state: "finalized", closeTs: NOW - 5000 });
    const newer = row({ id: ID_B, state: "closed", closeTs: NOW - 10 });
    const { app, repo } = appWith([], { ended: [older, newer] });
    const res = await app.request("/markets?state=ended");
    expect(res.status).toBe(200);
    const body = marketListSchema.parse(await res.json());
    expect(body.markets.map((m) => m.id)).toEqual([ID_B, ID_A]);
    expect(repo.listEnded).toHaveBeenCalledWith(NOW);
    expect(repo.listOpen).not.toHaveBeenCalled();
  });

  it("keeps open as the default and accepts state=open", async () => {
    const { app, repo } = appWith([row()], { ended: [row({ id: ID_B })] });
    for (const url of ["/markets", "/markets?state=open"]) {
      const body = marketListSchema.parse(await (await app.request(url)).json());
      expect(body.markets.map((m) => m.id)).toEqual([ID_A]);
    }
    expect(repo.listEnded).not.toHaveBeenCalled();
  });

  it("answers 400 invalid_query for an unknown state", async () => {
    const { app } = appWith([]);
    const res = await app.request("/markets?state=bogus");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_query" });
  });
});

describe("GET /markets/:id/candles", () => {
  const candles: Candle[] = [
    { t: NOW - 120, o: "1", h: "1.1", l: "0.9", c: "1.05", v: "10" },
    { t: NOW - 60, o: "1.05", h: "1.2", l: "1", c: "1.1", v: "11" },
  ];

  it("returns the stored candles with attribution, from 5 minutes before open up to now", async () => {
    const { app, repo } = appWith([row()], { candles });
    const res = await app.request(`/markets/${ID_A}/candles`);
    expect(res.status).toBe(200);
    expect(candleListSchema.parse(await res.json())).toEqual({
      candles,
      attribution: { text: "Data by CoinGecko API", url: "https://www.coingecko.com/en/api" },
    });
    expect(repo.candles).toHaveBeenCalledWith(row().referencePool, NOW - 600 - 300, NOW);
  });

  it("stops at close_ts once the market has ended", async () => {
    const { app, repo } = appWith([row({ closeTs: NOW - 1000, openTs: NOW - 4600 })], { candles });
    await app.request(`/markets/${ID_A}/candles`);
    expect(repo.candles).toHaveBeenCalledWith(row().referencePool, NOW - 4600 - 300, NOW - 1000);
  });

  it("answers 404 for an unknown market and 400 for a bad id, without reading candles", async () => {
    const { app, repo } = appWith([row()]);
    const missing = await app.request(`/markets/${ID_B}/candles`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "not_found" });
    expect((await app.request("/markets/nope/candles")).status).toBe(400);
    expect(repo.candles).not.toHaveBeenCalled();
  });

  it("returns an empty list when no candle is stored yet", async () => {
    const { app } = appWith([row()]);
    const body = candleListSchema.parse(
      await (await app.request(`/markets/${ID_A}/candles`)).json(),
    );
    expect(body.candles).toEqual([]);
  });
});

describe("GET /markets/:id/proof", () => {
  const proof = { json: '{"a":"1","b":["x"]}', sha256: "cd".repeat(32) };

  it("returns the stored proof byte for byte with its hash in a header", async () => {
    const { app } = appWith([row({ state: "proposed" })], { proof });
    const res = await app.request(`/markets/${ID_A}/proof`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("x-proof-sha256")).toBe(proof.sha256);
    expect(await res.text()).toBe(proof.json);
  });

  it("answers 404 not_found when the market has no proof", async () => {
    const { app } = appWith([row()]);
    const res = await app.request(`/markets/${ID_A}/proof`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("answers 400 for a bad id", async () => {
    const { app } = appWith([row()]);
    expect((await app.request("/markets/nope/proof")).status).toBe(400);
  });

  it("lets the web origin read the hash header", async () => {
    const { app } = appWith([row()], { proof });
    const res = await app.request(`/markets/${ID_A}/proof`, { headers: { Origin: webOrigin } });
    expect(res.headers.get("access-control-expose-headers")).toContain("X-Proof-Sha256");
  });
});

describe("placeholderOutcomePrices", () => {
  it("is an even split that sums to exactly 1", () => {
    const p = placeholderOutcomePrices();
    expect(Number(p.miss) + Number(p.hold) + Number(p.fake)).toBeCloseTo(1, 10);
  });
});
