import type { MarketAccount } from "@holyfake/client";
import { config } from "@holyfake/config";
import { faucetResponseSchema, marketListSchema, marketSchema } from "@holyfake/core";
import { describe, expect, it, vi } from "vitest";
import { createApp, type FaucetGrant } from "./app";
import type { ChainReader } from "./chain-reader";
import type { MarketRepo, MarketRow } from "./markets";

const NOW = 1_800_000_000;
const webOrigin = "http://localhost:3000";
const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW";
const ADDR_A = "HMfkKqkN6FQidmCQEWsgZwsL3bfbumdnoc1WG6G2Xqve";
const ADDR_B = "Cn21ugWevQtihRJZU3K6u9TRbW5JjQGgZiJTLU2tYeJk";
const WALLET = "9iEuP4ssRWvSCYSH1QMV6Fyt4bnTCTgBDpimkZmuYDDR";
const ID_A = "0b8f1c1e-2c1a-4f0e-9d51-0a8f3d6a1111";
const ID_B = "7d2f9a55-9a1b-4c70-8f3e-5f6b0c2d2222";

function row(id: string, onchainAddress: string | null, closeTs = NOW + 3000): MarketRow {
  return {
    id,
    onchainAddress,
    tokenAddress: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
    tokenSymbol: "QI",
    tokenName: "Quantum Inu",
    tokenImageUrl: null,
    referencePool: "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
    p0: "0.001",
    k: "0.00125",
    kBps: 2500,
    durationSec: 3600,
    openTs: NOW - 600,
    closeTs,
    state: "open",
    touchedAt: null,
    lastPrice: null,
    priceUpdatedAt: null,
    outcome: null,
    settlePrice: null,
    touched: null,
    held: null,
    proposedAt: null,
    reviewReason: null,
    proofSha256: null,
  };
}

function repo(rows: MarketRow[]): MarketRepo {
  return {
    listOpen: async () => rows,
    listEnded: async () => [],
    get: async (id) => rows.find((r) => r.id === id) ?? null,
    candles: async () => [],
    proof: async () => null,
  };
}

const account = (q: [bigint, bigint, bigint]) =>
  ({ b: 100_000_000n, q }) as unknown as MarketAccount;

function chainReader(markets: Record<string, MarketAccount>) {
  const read = vi.fn(async (_a: readonly string[]) => ({
    config: { feeBps: 100, usdcMint: "UsdcMint1111111111111111111111111111111111" } as never,
    markets: new Map(Object.entries(markets)),
  }));
  const reader: ChainReader = { programId: PROGRAM as never, read };
  return { reader, read };
}

describe("market routes with chain reads", () => {
  it("quotes every listed market from one chain read", async () => {
    const { reader, read } = chainReader({
      [ADDR_A]: account([0n, 100_000_000n, 0n]),
      [ADDR_B]: account([0n, 0n, 0n]),
    });
    const app = createApp({
      checkDb: async () => {},
      webOrigin,
      markets: repo([
        row(ID_A, ADDR_A),
        row(ID_B, ADDR_B, NOW + 4000),
        row("a1b2c3d4-0000-4000-8000-000000000003", null),
      ]),
      chain: reader,
      now: () => NOW,
    });
    const body = marketListSchema.parse(await (await app.request("/markets")).json());
    expect(read).toHaveBeenCalledTimes(1);
    const a = body.markets.find((m) => m.id === ID_A);
    expect(Number(a?.outcomePrices.hold)).toBeCloseTo(0.576117, 5);
    expect(a?.q).toEqual(["0", "100000000", "0"]);
    expect(a?.programId).toBe(PROGRAM);
    expect(body.markets.find((m) => m.id === ID_B)?.outcomePrices.fake).toBe("0.333333");
  });

  it("serves one market's chain data on the detail route", async () => {
    const { reader } = chainReader({ [ADDR_A]: account([1n, 2n, 3n]) });
    const app = createApp({
      checkDb: async () => {},
      webOrigin,
      markets: repo([row(ID_A, ADDR_A)]),
      chain: reader,
      now: () => NOW,
    });
    const m = marketSchema.parse(await (await app.request(`/markets/${ID_A}`)).json());
    expect(m.q).toEqual(["1", "2", "3"]);
    expect(m.feeBps).toBe(100);
    expect(m.mints?.miss).toBeTruthy();
  });

  it("falls back to placeholder prices without failing the request when the chain is down", async () => {
    const reader: ChainReader = { programId: PROGRAM as never, read: async () => null };
    const app = createApp({
      checkDb: async () => {},
      webOrigin,
      markets: repo([row(ID_A, ADDR_A)]),
      chain: reader,
      now: () => NOW,
    });
    const res = await app.request("/markets");
    expect(res.status).toBe(200);
    const m = marketListSchema.parse(await res.json()).markets[0];
    expect(m?.outcomePrices).toEqual({ miss: "0.3333", hold: "0.3333", fake: "0.3334" });
    expect(m?.q).toBeNull();
  });
});

function faucetApp(over: { mint?: (w: string) => Promise<FaucetGrant>; off?: boolean } = {}) {
  const mint = vi.fn(
    over.mint ??
      (async (): Promise<FaucetGrant> => ({ ok: true, signature: "sig123", amountSol: 0.02 })),
  );
  const app = createApp({
    checkDb: async () => {},
    webOrigin,
    now: () => NOW,
    faucet: over.off ? null : { mint },
  });
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    app.request("/faucet", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { post, mint };
}

describe("POST /faucet", () => {
  it("mints test USDC, sends SOL if needed, and answers the signature and both amounts", async () => {
    const { post, mint } = faucetApp();
    const res = await post({ wallet: WALLET });
    expect(res.status).toBe(200);
    expect(faucetResponseSchema.parse(await res.json())).toEqual({
      signature: "sig123",
      amountUsdc: config.faucet.amountUsdc,
      amountSol: 0.02,
    });
    expect(mint).toHaveBeenCalledWith(WALLET);
  });

  it("answers 400 invalid_wallet for a body that is not a base58 address", async () => {
    const { post, mint } = faucetApp();
    for (const body of [{ wallet: "nope" }, {}, { wallet: 5 }, "not json"]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_wallet" });
    }
    expect(mint).not.toHaveBeenCalled();
  });

  it("answers 429 rate_limited with retryAfterSec for a wallet that was just funded", async () => {
    const { post, mint } = faucetApp();
    await post({ wallet: WALLET });
    const res = await post({ wallet: WALLET });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: "rate_limited",
      retryAfterSec: config.faucet.perWalletCooldownSec,
    });
    expect(res.headers.get("retry-after")).toBe(String(config.faucet.perWalletCooldownSec));
    expect(mint).toHaveBeenCalledTimes(1);
  });

  it("limits grants per IP and ignores X-Forwarded-For", async () => {
    const { post } = faucetApp();
    const wallets = [
      WALLET,
      ADDR_A,
      ADDR_B,
      "So11111111111111111111111111111111111111112",
      "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
      "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
    ];
    const statuses: number[] = [];
    for (const [i, wallet] of wallets.entries()) {
      statuses.push((await post({ wallet }, { "x-forwarded-for": `9.9.9.${i}` })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it("answers 503 faucet_off when the api has no minter", async () => {
    const { post } = faucetApp({ off: true });
    const res = await post({ wallet: WALLET });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "faucet_off" });
  });

  it("answers 502 faucet_failed when the mint fails, and lets the wallet try again", async () => {
    let fail = true;
    const { post } = faucetApp({
      mint: async () => {
        if (fail) throw new Error("rpc down");
        return { ok: true, signature: "sig2", amountSol: 0 };
      },
    });
    const first = await post({ wallet: WALLET });
    expect(first.status).toBe(502);
    expect(await first.json()).toEqual({ error: "faucet_failed" });
    fail = false;
    expect((await post({ wallet: WALLET })).status).toBe(200);
  });

  it("answers 503 faucet_low_funds when the resolver wallet is low, and lets the wallet retry", async () => {
    let low = true;
    const { post } = faucetApp({
      mint: async () =>
        low
          ? { ok: false, reason: "faucet_low_funds" }
          : { ok: true, signature: "s", amountSol: 0 },
    });
    const first = await post({ wallet: WALLET });
    expect(first.status).toBe(503);
    expect(await first.json()).toEqual({ error: "faucet_low_funds" });
    low = false;
    expect((await post({ wallet: WALLET })).status).toBe(200);
  });
});
