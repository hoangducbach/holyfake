import { marketListSchema, marketSchema } from "@holyfake/core";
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
    ...over,
  };
}

function appWith(rows: MarketRow[]) {
  const repo: MarketRepo = {
    listOpen: vi.fn(async () => rows),
    get: vi.fn(async (id: string) => rows.find((r) => r.id === id) ?? null),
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
      outcomePrices: { miss: "0.3333", hold: "0.3333", fake: "0.3334" },
      dumpChance: expect.stringMatching(/^0\.5000/),
      attribution: { text: "Data by CoinGecko API", url: "https://www.coingecko.com/en/api" },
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

describe("placeholderOutcomePrices", () => {
  it("is an even split that sums to exactly 1", () => {
    const p = placeholderOutcomePrices();
    expect(Number(p.miss) + Number(p.hold) + Number(p.fake)).toBeCloseTo(1, 10);
  });
});
