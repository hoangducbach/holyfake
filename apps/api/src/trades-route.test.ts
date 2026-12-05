import { type Trade, tradeEventSchemas, tradesResponseSchema } from "@holyfake/core";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { createStreamGate } from "./live-core";
import type { MarketRepo, MarketRow } from "./markets";
import type { ScanResult } from "./trade-scanner";
import { createTradeHub } from "./trades-hub";
import type { TradeDeps } from "./trades-route";

const NOW = 1_800_000_000;
const ID = "0b8f1c1e-2c1a-4f0e-9d51-0a8f3d6a1111";
const ADDRESS = "5RaKWYebrTE6AKawMYU7TiCbrDm6gfMheU3wgpUw1REu";

function row(over: Partial<MarketRow> = {}): MarketRow {
  return {
    id: ID,
    onchainAddress: ADDRESS,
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

const trade = (signature: string, index = 0): Trade => ({
  signature,
  index,
  ts: NOW - 10,
  wallet: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
  kind: "buy",
  outcome: "FAKE",
  tokens: "2.500000",
  usdc: "1.234567",
  fee: "0.012345",
});

function setup(
  opts: { market?: () => MarketRow | null; now?: () => number; scans?: ScanResult[] } & Partial<
    Omit<TradeDeps, "hub" | "gate" | "store">
  > = {},
) {
  const scans = opts.scans ?? [];
  const scan = vi.fn(async () => scans.shift() ?? { trades: [], backfill: false });
  const hub = createTradeHub({
    scan,
    pollSeconds: 0.03,
    refreshSeconds: 60,
    refreshWaitSeconds: 1,
    log: () => {},
  });
  const stored = [trade("new"), trade("old", 1), trade("old", 0)];
  const latest = vi.fn(async (_id: string, limit: number) => stored.slice(0, limit));
  const gate = createStreamGate({ maxPerIp: 2, maxTotal: 10 });
  const markets: MarketRepo = {
    listOpen: async () => [],
    listEnded: async () => [],
    get: async (id) => (id === ID ? (opts.market ?? (() => row()))() : null),
    candles: async () => [],
    proof: async () => null,
  };
  const app = createApp({
    checkDb: async () => {},
    webOrigin: "http://localhost:3000",
    now: opts.now ?? (() => NOW),
    markets,
    trades: {
      hub,
      store: { latest },
      gate,
      pageSize: opts.pageSize ?? 2,
      pollSeconds: opts.pollSeconds ?? 60,
      heartbeatSeconds: opts.heartbeatSeconds ?? 60,
      maxStreamSeconds: opts.maxStreamSeconds ?? 600,
    },
  });
  return { app, hub, gate, scan, latest };
}

type Sse = { event: string; data: unknown };

async function readEvents(res: Response, done: (events: Sse[]) => boolean) {
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  const events: Sse[] = [];
  let buffer = "";
  while (!done(events)) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let end = buffer.indexOf("\n\n");
    while (end >= 0) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      end = buffer.indexOf("\n\n");
      if (frame.startsWith(":")) continue;
      const event = /^event: (.*)$/m.exec(frame)?.[1] ?? "message";
      const data = JSON.parse(/^data: (.*)$/m.exec(frame)?.[1] ?? "null");
      events.push({
        event,
        data: tradeEventSchemas[event as keyof typeof tradeEventSchemas].parse(data),
      });
    }
  }
  await reader.cancel();
  return events;
}

const settle = () => new Promise((r) => setTimeout(r, 20));

describe("GET /markets/:id/trades", () => {
  it("polls the chain, then answers the newest stored trades, at most pageSize", async () => {
    const { app, scan, latest } = setup();
    const res = await app.request(`/markets/${ID}/trades`);
    expect(res.status).toBe(200);
    const body = tradesResponseSchema.parse(await res.json());
    expect(body.trades.map((t) => `${t.signature}#${t.index}`)).toEqual(["new#0", "old#1"]);
    expect(scan).toHaveBeenCalledWith({ id: ID, address: ADDRESS });
    expect(latest).toHaveBeenCalledWith(ID, 2);
    // Polled just now: the next request reads Postgres only.
    await app.request(`/markets/${ID}/trades`);
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it("works for ended markets, and is empty for a market not on chain", async () => {
    const ended = setup({ market: () => row({ state: "finalized", closeTs: NOW - 10 }) });
    const res = await ended.app.request(`/markets/${ID}/trades`);
    expect(tradesResponseSchema.parse(await res.json()).trades).toHaveLength(2);

    const offChain = setup({ market: () => row({ onchainAddress: null }) });
    const empty = await offChain.app.request(`/markets/${ID}/trades`);
    expect(await empty.json()).toEqual({ trades: [] });
    expect(offChain.scan).not.toHaveBeenCalled();
  });

  it("answers 400 for a bad id and 404 for an unknown market", async () => {
    const { app } = setup();
    expect((await app.request("/markets/nope/trades")).status).toBe(400);
    const missing = await app.request("/markets/7d2f9a55-9a1b-4c70-8f3e-5f6b0c2d2222/trades");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "not_found" });
  });
});

describe("GET /markets/:id/trades/stream", () => {
  it("streams the trades each poll stores, in order, after the backfill", async () => {
    const { app, hub } = setup({
      pollSeconds: 0.03,
      scans: [
        { trades: [trade("history")], backfill: true },
        { trades: [trade("t1", 0), trade("t1", 1)], backfill: false },
        { trades: [trade("t2")], backfill: false },
      ],
    });
    const res = await app.request(`/markets/${ID}/trades/stream`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = await readEvents(res, (e) => e.length >= 3);
    expect(
      events.map((e) => `${e.event}:${(e.data as Trade).signature}#${(e.data as Trade).index}`),
    ).toEqual(["trade:t1#0", "trade:t1#1", "trade:t2#0"]);
    hub.close();
  });

  it("ends with market_closed at once for a closed or off-chain market, without a slot", async () => {
    for (const market of [
      row({ state: "closed" }),
      row({ closeTs: NOW }),
      row({ onchainAddress: null }),
    ]) {
      const { app, gate, scan } = setup({ market: () => market });
      const res = await app.request(`/markets/${ID}/trades/stream`);
      expect(await readEvents(res, () => false)).toEqual([
        { event: "end", data: { reason: "market_closed" } },
      ]);
      expect(gate.open).toBe(0);
      expect(scan).not.toHaveBeenCalled();
    }
  });

  it("ends with market_closed when trading closes, and frees the slot", async () => {
    let now = NOW;
    const { app, gate } = setup({ now: () => now, pollSeconds: 0.03 });
    const res = await app.request(`/markets/${ID}/trades/stream`);
    now = NOW + 3000;
    const events = await readEvents(res, (e) => e.some((x) => x.event === "end"));
    expect(events).toEqual([{ event: "end", data: { reason: "market_closed" } }]);
    await settle();
    expect(gate.open).toBe(0);
  });

  it("ends after maxStreamSeconds, and on server close", async () => {
    const aged = setup({ maxStreamSeconds: 0.05 });
    const res = await aged.app.request(`/markets/${ID}/trades/stream`);
    expect((await readEvents(res, (e) => e.length > 0)).at(-1)).toEqual({
      event: "end",
      data: { reason: "max_duration" },
    });

    const closing = setup();
    const open = await closing.app.request(`/markets/${ID}/trades/stream`);
    setTimeout(() => closing.hub.close(), 10);
    expect(await readEvents(open, (e) => e.length > 0)).toEqual([
      { event: "end", data: { reason: "server_closing" } },
    ]);
  });

  it("refuses more streams per IP than allowed", async () => {
    const { app, gate } = setup();
    const first = await app.request(`/markets/${ID}/trades/stream`);
    const second = await app.request(`/markets/${ID}/trades/stream`);
    const third = await app.request(`/markets/${ID}/trades/stream`);
    expect([first.status, second.status, third.status]).toEqual([200, 200, 429]);
    expect(await third.json()).toMatchObject({ error: "rate_limited" });
    await (first.body as ReadableStream).cancel();
    await settle();
    expect(gate.open).toBe(1);
    await (second.body as ReadableStream).cancel();
  });
});
