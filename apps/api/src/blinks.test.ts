import {
  type ConfigAccount,
  generated,
  type MarketAccount,
  type OutcomeIndex,
} from "@holyfake/client";
import { config } from "@holyfake/config";
import { actionGetResponseSchema, actionPostResponseSchema } from "@holyfake/core";
import {
  address,
  decompileTransactionMessage,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
} from "@solana/kit";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import type { ChainReader } from "./chain-reader";
import type { MarketRepo, MarketRow } from "./markets";

const NOW = 1_800_000_000;
const webOrigin = "http://localhost:3000";
const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW";
const USDC = "8FEpqJo6sBLrdkW8JGd7N4KzMARLjMBYeeuRYTDvqPa8";
const MARKET = "HMfkKqkN6FQidmCQEWsgZwsL3bfbumdnoc1WG6G2Xqve";
const WALLET = "9iEuP4ssRWvSCYSH1QMV6Fyt4bnTCTgBDpimkZmuYDDR";
const ID = "0b8f1c1e-2c1a-4f0e-9d51-0a8f3d6a1111";
const BLOCKHASH = "4uQeVj5tqViQh7yWWGStvkEG1Zmhx6uasJtWCJziofM";
const COMPUTE_BUDGET_PROGRAM_ADDRESS = address("ComputeBudget111111111111111111111111111111");
const ASSOCIATED_TOKEN_PROGRAM_ADDRESS = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

function row(over: Partial<MarketRow> = {}): MarketRow {
  return {
    id: ID,
    onchainAddress: MARKET,
    tokenAddress: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
    tokenSymbol: "QI",
    tokenName: "Quantum Inu",
    tokenImageUrl: "https://coin-images.example.com/qi.png",
    referencePool: "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
    p0: "0.001",
    k: "0.0015",
    kBps: 5000,
    durationSec: 14_400,
    openTs: NOW - 600,
    closeTs: NOW + 3000,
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
    ...over,
  };
}

const repo = (rows: MarketRow[]): MarketRepo => ({
  listOpen: async () => rows,
  listEnded: async () => [],
  get: async (id) => rows.find((r) => r.id === id) ?? null,
  candles: async () => [],
  proof: async () => null,
});

function reader(opts: { account?: Partial<MarketAccount> | null; maxTrade?: bigint } = {}) {
  const account =
    opts.account === null
      ? undefined
      : ({
          b: 100_000_000n,
          q: [0n, 20_000_000n, 0n],
          state: { kind: "open" },
          ...opts.account,
        } as unknown as MarketAccount);
  const read = vi.fn(async (_a: readonly string[]) => ({
    config: {
      feeBps: 100,
      usdcMint: USDC,
      maxTradeAmount: opts.maxTrade ?? 100_000_000n,
    } as unknown as ConfigAccount,
    markets: new Map(account ? [[MARKET, account]] : []),
  }));
  const chain: ChainReader = { programId: PROGRAM as never, read };
  return { chain, read };
}

type TestApp = ReturnType<typeof createApp>;

function makeApp(
  over: { rows?: MarketRow[]; chain?: ChainReader | undefined; noChain?: boolean } = {},
) {
  const chain = over.noChain ? undefined : (over.chain ?? reader().chain);
  const blockhash = vi.fn(async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 500n }));
  const app = createApp({
    checkDb: async () => {},
    webOrigin,
    markets: repo(over.rows ?? [row()]),
    chain,
    now: () => NOW,
    latestBlockhash: blockhash,
  });
  return { app, blockhash };
}

const get = (app: TestApp, path = `/actions/markets/${ID}`) =>
  app.request(`http://api.test${path}`);
const post = (
  app: TestApp,
  query = "outcome=hold&amount=5",
  body: unknown = { account: WALLET },
  path = `/actions/markets/${ID}/buy`,
) =>
  app.request(`http://api.test${path}?${query}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
  "access-control-allow-headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "access-control-expose-headers": "X-Action-Version, X-Blockchain-Ids",
  "x-action-version": config.blinks.actionVersion,
  "x-blockchain-ids": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
};

function expectCors(res: Response) {
  for (const [name, value] of Object.entries(CORS)) expect(res.headers.get(name), name).toBe(value);
}

describe("GET /actions/markets/:id", () => {
  it("describes the market with a button group per outcome", async () => {
    const { app } = makeApp();
    const res = await get(app);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expectCors(res);
    const body = actionGetResponseSchema.parse(await res.json());
    expect(body.title).toBe("Does $QI reach +50% in 4 h, and stay there?");
    expect(body.icon).toBe("https://coin-images.example.com/qi.png");
    expect(body.description).toContain("chance it dumps if it gets there");
    expect(body.description).toContain("Data by CoinGecko API");
    expect(body.links.actions).toHaveLength(9);
    expect(body.links.actions[0]?.href).toBe(
      `http://api.test/actions/markets/${ID}/buy?outcome=hold&amount=5`,
    );
  });

  it("prices the description from the chain account", async () => {
    const { app } = makeApp();
    const body = actionGetResponseSchema.parse(await (await get(app)).json());
    // q = (0, 20, 0), b = 100: e^0.2 / (2 + e^0.2) = 0.379 for HOLD, 0.310 for the others.
    expect(body.description).toMatch(/^Real pump 0.38, Fake pump 0.31, Never got there 0.31 USDC./);
  });

  it("uses the API's own icon when the token image is not a PNG, WebP or SVG", async () => {
    const { app } = makeApp({ rows: [row({ tokenImageUrl: "https://x.example.com/a.jpg" })] });
    const body = actionGetResponseSchema.parse(await (await get(app)).json());
    expect(body.icon).toBe("http://api.test/actions/icon.svg");
  });

  it("answers an unknown market with the Action error shape", async () => {
    const { app } = makeApp();
    for (const path of [
      "/actions/markets/7d2f9a55-9a1b-4c70-8f3e-5f6b0c2d2222",
      "/actions/markets/not-a-uuid",
    ]) {
      const res = await get(app, path);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ message: "Market not found." });
      expectCors(res);
    }
  });

  it("says plainly that a market that is not open has closed", async () => {
    for (const r of [row({ state: "proposed" }), row({ closeTs: NOW - 1 })]) {
      const res = await get(makeApp({ rows: [r] }).app);
      expect(res.status).toBe(410);
      expect(await res.json()).toEqual({ message: "This market has closed." });
    }
    const onChainClosed = reader({ account: { state: { kind: "underReview" } } });
    const res = await get(makeApp({ chain: onChainClosed.chain }).app);
    expect(res.status).toBe(410);
  });

  it("refuses a market that is not on chain, or when the chain cannot be read", async () => {
    const off = await get(makeApp({ rows: [row({ onchainAddress: null })] }).app);
    expect(off.status).toBe(409);
    expect(await off.json()).toEqual({ message: "This market is not open for trading yet." });

    const missing = await get(makeApp({ chain: reader({ account: null }).chain }).app);
    expect(missing.status).toBe(409);

    const down = await get(
      makeApp({ chain: { programId: PROGRAM as never, read: async () => null } }).app,
    );
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      message: "Could not read the market. Try again in a moment.",
    });

    expect((await get(makeApp({ noChain: true }).app)).status).toBe(503);
  });
});

describe("OPTIONS, actions.json and the icon", () => {
  it("answers preflight on every action route with the required headers, for any origin", async () => {
    const { app } = makeApp();
    for (const path of [`/actions/markets/${ID}`, `/actions/markets/${ID}/buy`, "/actions.json"]) {
      const res = await app.request(`http://api.test${path}`, {
        method: "OPTIONS",
        headers: {
          origin: "https://dial.to",
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type",
        },
      });
      expect(res.status, path).toBeLessThan(300);
      expectCors(res);
    }
  });

  it("serves actions.json with rules that map the web's market page to the action", async () => {
    const res = await makeApp().app.request("http://api.test/actions.json");
    expect(res.status).toBe(200);
    expectCors(res);
    expect(await res.json()).toEqual({
      rules: [
        { pathPattern: "/markets/*", apiPath: "http://api.test/actions/markets/*" },
        { pathPattern: "/actions/**", apiPath: "/actions/**" },
      ],
    });
  });

  it("serves an SVG icon with CORS", async () => {
    const res = await makeApp().app.request("http://api.test/actions/icon.svg");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.text()).toContain("<svg");
  });

  it("keeps the rest of the API on the web origin only", async () => {
    const { app } = makeApp();
    const res = await app.request("http://api.test/health", { headers: { origin: webOrigin } });
    expect(res.headers.get("access-control-allow-origin")).toBe(webOrigin);
    const markets = await app.request("http://api.test/markets", {
      headers: { origin: "https://dial.to" },
    });
    expect(markets.headers.get("access-control-allow-origin")).toBeNull();
    expect(markets.headers.get("x-action-version")).toBeNull();
  });
});

async function decode(base64: string) {
  const bytes = getBase64Encoder().encode(base64);
  const tx = getTransactionDecoder().decode(bytes);
  const compiled = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  const message = decompileTransactionMessage(compiled);
  return { tx, message };
}

type BuyInput = Parameters<typeof generated.parseUserBuyInstruction>[0];

async function boughtFrom(res: Response) {
  const { message } = await decode(actionPostResponseSchema.parse(await res.json()).transaction);
  return generated.parseUserBuyInstruction(message.instructions[3] as BuyInput);
}

describe("POST /actions/markets/:id/buy", () => {
  it("returns an unsigned transaction: compute budget, ATA creation, then one user_buy", async () => {
    const { app, blockhash } = makeApp();
    const res = await post(app, "outcome=fake&amount=5");
    expect(res.status).toBe(200);
    expectCors(res);
    const body = actionPostResponseSchema.parse(await res.json());
    expect(blockhash).toHaveBeenCalledTimes(1);

    const { tx, message } = await decode(body.transaction);
    expect(message.feePayer.address).toBe(WALLET);
    expect((message.lifetimeConstraint as { blockhash: string }).blockhash).toBe(BLOCKHASH);
    expect(Object.values(tx.signatures).every((s) => s === null || s.every((b) => b === 0))).toBe(
      true,
    );

    expect(
      (message.instructions as readonly { programAddress: string }[]).map(
        (ix) => ix.programAddress,
      ),
    ).toEqual([
      COMPUTE_BUDGET_PROGRAM_ADDRESS,
      ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
      ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
      address(PROGRAM),
    ]);
    const buy = generated.parseUserBuyInstruction(message.instructions[3] as BuyInput);
    expect(buy.accounts.market.address).toBe(MARKET);
    expect(buy.accounts.user.address).toBe(WALLET);
    expect(buy.data.outcome).toBe(2 satisfies OutcomeIndex);
    expect(buy.data.amount).toBeGreaterThan(0n);
    // The budget is 5 USDC; max_cost is the quote plus 1%, so it stays within 5 USDC + 1%.
    expect(buy.data.maxCost).toBeLessThanOrEqual(5_050_000n);
    expect(buy.data.maxCost).toBeGreaterThan(4_900_000n);
    expect(body.message).toContain("Fake pump");
    expect(body.message).toContain("$QI");
    expect(body.message).toMatch(/at most 5\.0\d+ USDC/);
  });

  it("buys more tokens of an outcome that is cheaper", async () => {
    const hold = (await boughtFrom(await post(makeApp().app, "outcome=hold&amount=10"))).data;
    const miss = (await boughtFrom(await post(makeApp().app, "outcome=miss&amount=10"))).data;
    expect(hold.outcome).toBe(1);
    expect(miss.outcome).toBe(0);
    expect(miss.amount).toBeGreaterThan(hold.amount);
  });

  it("caps the purchase at the on-chain per-trade limit", async () => {
    const { chain } = reader({ maxTrade: 1_000_000n });
    const buy = await boughtFrom(await post(makeApp({ chain }).app, "outcome=miss&amount=1"));
    expect(buy.data.amount).toBe(1_000_000n);
  });

  it("rejects an account that is not an address", async () => {
    const { app } = makeApp();
    for (const body of [{ account: "nope" }, {}, { account: 5 }, "not json"]) {
      const res = await post(app, "outcome=hold&amount=5", body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ message: "The account is not a valid Solana address." });
      expectCors(res);
    }
  });

  it("rejects an unknown outcome and an amount outside the allowed range", async () => {
    const { app } = makeApp();
    const bad = await post(app, "outcome=touch&amount=5");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ message: "Choose hold, fake or miss." });
    for (const amount of ["0.5", "100.01", "abc", "", "-5", "1e3", "5.1234567"]) {
      const res = await post(app, `outcome=hold&amount=${amount}`);
      expect(res.status, amount).toBe(400);
      expect(await res.json()).toEqual({
        message: `Enter an amount between ${config.blinks.minUsdc} and ${config.blinks.maxUsdc} USDC.`,
      });
    }
  });

  it("rejects an amount above the on-chain per-trade limit", async () => {
    const { chain } = reader({ maxTrade: 8_000_000n });
    const res = await post(makeApp({ chain }).app, "outcome=hold&amount=9");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message: "The most you can trade at once is 8 USDC." });
  });

  it("refuses a market that has closed, is unknown, or is not on chain", async () => {
    const closed = await post(makeApp({ rows: [row({ closeTs: NOW - 1 })] }).app);
    expect(closed.status).toBe(410);
    expect(await closed.json()).toEqual({ message: "This market has closed." });

    const unknown = await post(
      makeApp().app,
      "outcome=hold&amount=5",
      { account: WALLET },
      "/actions/markets/7d2f9a55-9a1b-4c70-8f3e-5f6b0c2d2222/buy",
    );
    expect(unknown.status).toBe(404);

    const off = await post(makeApp({ rows: [row({ onchainAddress: null })] }).app);
    expect(off.status).toBe(409);

    const future = await post(makeApp({ rows: [row({ openTs: NOW + 60 })] }).app);
    expect(future.status).toBe(409);
    expect(await future.json()).toEqual({ message: "This market has not opened yet." });
  });

  it("answers 503 when the chain or the blockhash cannot be read", async () => {
    const down = await post(
      makeApp({ chain: { programId: PROGRAM as never, read: async () => null } }).app,
    );
    expect(down.status).toBe(503);
    const noHash = createApp({
      checkDb: async () => {},
      webOrigin,
      markets: repo([row()]),
      chain: reader().chain,
      now: () => NOW,
      latestBlockhash: async () => {
        throw new Error("rpc down");
      },
    });
    const res = await post(noHash);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      message: "Could not prepare the transaction. Try again in a moment.",
    });
  });

  it("limits POSTs per IP and ignores X-Forwarded-For", async () => {
    const { app } = makeApp();
    const statuses: number[] = [];
    let last: Response | undefined;
    for (let i = 0; i < config.blinks.perIpPerMinute + 1; i++) {
      last = await app.request(`http://api.test/actions/markets/${ID}/buy?outcome=hold&amount=5`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `9.9.9.${i}` },
        body: JSON.stringify({ account: WALLET }),
      });
      statuses.push(last.status);
    }
    expect(statuses.slice(0, -1).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    expect(last?.headers.get("retry-after")).toBeTruthy();
    expect(await last?.json()).toEqual({ message: expect.stringContaining("Too many requests") });
    expectCors(last as Response);
  });
});
