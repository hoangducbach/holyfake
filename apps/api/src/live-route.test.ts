import { liveEventSchemas, liveStatsSchema } from "@holyfake/core";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createStreamGate } from "./live-core";
import { type Connect, createLiveHub, type LiveHubLimits, type UpstreamHandlers } from "./live-hub";
import type { LiveDeps } from "./live-route";
import type { MarketRepo, MarketRow } from "./markets";

const NOW = 1_800_000_000;
const webOrigin = "http://localhost:3000";
const ID = "0b8f1c1e-2c1a-4f0e-9d51-0a8f3d6a1111";
const POOL = "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn";

const limits: LiveHubLimits = {
  graceSeconds: 30,
  creditsPerDay: 3000,
  creditsPerMessage: 0.1,
  maxPools: 4,
  backoff: { baseMs: 1000, maxMs: 60_000 },
  staleSeconds: 30,
  refusedRetrySeconds: 3600,
};

function row(over: Partial<MarketRow> = {}): MarketRow {
  return {
    id: ID,
    onchainAddress: null,
    tokenAddress: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
    tokenSymbol: "QI",
    tokenName: "Quantum Inu",
    tokenImageUrl: null,
    referencePool: POOL,
    p0: "0.001",
    k: "0.00125",
    kBps: 2500,
    durationSec: 3600,
    openTs: NOW - 600,
    closeTs: NOW + 3000,
    state: "open",
    touchedAt: null,
    lastPrice: "0.0011",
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

function repo(get: () => MarketRow | null): MarketRepo {
  return {
    listOpen: async () => [],
    listEnded: async () => [],
    get: async (id) => (id === ID ? get() : null),
    candles: async () => [],
    proof: async () => null,
  };
}

function setup(
  opts: { market?: () => MarketRow | null; connect?: Connect | null; now?: () => number } & Partial<
    Omit<LiveDeps, "hub" | "gate">
  > = {},
) {
  const hub = createLiveHub({ connect: opts.connect ?? null, limits, log: () => {} });
  const gate = createStreamGate({ maxPerIp: 2, maxTotal: 10 });
  const app = createApp({
    checkDb: async () => {},
    webOrigin,
    now: opts.now ?? (() => NOW),
    markets: repo(opts.market ?? (() => row())),
    live: {
      hub,
      gate,
      pollSeconds: opts.pollSeconds ?? 60,
      heartbeatSeconds: opts.heartbeatSeconds ?? 60,
      maxStreamSeconds: opts.maxStreamSeconds ?? 600,
    },
  });
  return { app, hub, gate };
}

type Sse = { event: string; data: unknown };

/** Reads SSE frames until `done` says stop or the stream ends. Comments are returned as event ":". */
async function readEvents(res: Response, done: (events: Sse[]) => boolean, onEvent?: () => void) {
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
      if (frame.startsWith(":")) {
        events.push({ event: ":", data: null });
        continue;
      }
      const event = /^event: (.*)$/m.exec(frame)?.[1] ?? "message";
      const data = /^data: (.*)$/m.exec(frame)?.[1];
      events.push({ event, data: data === undefined ? null : JSON.parse(data) });
      onEvent?.();
    }
  }
  await reader.cancel();
  return events;
}

const parsed = (e: Sse) =>
  liveEventSchemas[e.event as keyof typeof liveEventSchemas].parse(e.data) as unknown;

describe("GET /markets/:id/live", () => {
  it("streams the status and the polled price to the web origin", async () => {
    const { app } = setup();
    const res = await app.request(`/markets/${ID}/live`, { headers: { Origin: webOrigin } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("access-control-allow-origin")).toBe(webOrigin);
    const events = await readEvents(res, (e) => e.length >= 2);
    expect(events.map((e) => [e.event, parsed(e)])).toEqual([
      ["price", { price: "0.0011", t: NOW - 20, source: "poll" }],
      ["status", { mode: "poll", reason: "no_key" }],
    ]);
  });

  it("forwards live prices and candles from the upstream", async () => {
    let handlers: UpstreamHandlers | undefined;
    const connect: Connect = (h) => {
      handlers = h;
      return { send: () => {}, close: () => {} };
    };
    const { app, hub } = setup({ connect });
    const res = await app.request(`/markets/${ID}/live`);
    let fed = false;
    const events = await readEvents(
      res,
      (e) => e.some((x) => x.event === "price" && (x.data as { source: string }).source === "ws"),
      () => {
        if (fed || !handlers) return;
        fed = true;
        handlers.onOpen();
        handlers.onText(
          '{"type":"confirm_subscription","identifier":"{\\"channel\\":\\"OnchainOHLCV\\"}"}',
        );
        handlers.onText(
          JSON.stringify({ ch: "G3", pa: POOL, t: NOW - 30, o: 1, h: 1, l: 1, c: 0.0012, v: 5 }),
        );
      },
    );
    expect(events.map((e) => [e.event, parsed(e)]).slice(0, 3)).toEqual([
      ["price", { price: "0.0011", t: NOW - 20, source: "poll" }],
      ["status", { mode: "poll", reason: "connecting" }],
      ["status", { mode: "live" }],
    ]);
    expect(events.map((e) => e.event).slice(3)).toEqual(["candle", "price"]);
    expect(parsed(events[3] as Sse)).toEqual({
      t: NOW - 30,
      o: "1",
      h: "1",
      l: "1",
      c: "0.0012",
      v: "5",
    });
    expect((events[4] as Sse).data).toMatchObject({ price: "0.0012", source: "ws" });
    hub.close();
  });

  it("sends heartbeat comments and polls again while not live", async () => {
    let price = "0.0011";
    let at = NOW - 20;
    const { app } = setup({
      market: () => row({ lastPrice: price, priceUpdatedAt: at }),
      pollSeconds: 0.05,
      heartbeatSeconds: 0.03,
    });
    const res = await app.request(`/markets/${ID}/live`);
    let changed = false;
    const events = await readEvents(
      res,
      (e) => e.filter((x) => x.event === "price").length >= 2 && e.some((x) => x.event === ":"),
      () => {
        if (changed) return;
        changed = true;
        price = "0.0013";
        at = NOW - 5;
      },
    );
    expect(events.filter((e) => e.event === "price").map(parsed)).toEqual([
      { price: "0.0011", t: NOW - 20, source: "poll" },
      { price: "0.0013", t: NOW - 5, source: "poll" },
    ]);
  });

  it("ends the stream when the market closes", async () => {
    let now = NOW;
    const { app, gate } = setup({ now: () => now, pollSeconds: 0.05 });
    const res = await app.request(`/markets/${ID}/live`);
    const events = await readEvents(
      res,
      (e) => e.some((x) => x.event === "end"),
      () => {
        now = NOW + 3000;
      },
    );
    expect(events.at(-1)).toEqual({ event: "end", data: { reason: "market_closed" } });
    await new Promise((r) => setTimeout(r, 20));
    expect(gate.open).toBe(0);
  });

  it("ends the stream after maxStreamSeconds", async () => {
    const { app } = setup({ maxStreamSeconds: 0.05 });
    const res = await app.request(`/markets/${ID}/live`);
    const events = await readEvents(res, (e) => e.some((x) => x.event === "end"));
    expect(events.at(-1)).toEqual({ event: "end", data: { reason: "max_duration" } });
  });

  it("refuses more streams per IP than allowed, and frees the slot when a stream closes", async () => {
    const { app, gate } = setup();
    const first = await app.request(`/markets/${ID}/live`);
    const second = await app.request(`/markets/${ID}/live`);
    const third = await app.request(`/markets/${ID}/live`);
    expect([first.status, second.status, third.status]).toEqual([200, 200, 429]);
    expect(await third.json()).toMatchObject({ error: "rate_limited" });
    await readEvents(first, (e) => e.length >= 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(gate.open).toBe(1);
    await readEvents(second, (e) => e.length >= 1);
  });

  it("answers 404 for an unknown market and 409 for one that is not open", async () => {
    const { app } = setup({ market: () => row({ state: "closed" }) });
    const closed = await app.request(`/markets/${ID}/live`);
    expect(closed.status).toBe(409);
    expect(await closed.json()).toEqual({ error: "market_closed" });
    const missing = await app.request("/markets/7d2f9a55-9a1b-4c70-8f3e-5f6b0c2d2222/live");
    expect(missing.status).toBe(404);
  });
});

describe("GET /live/stats", () => {
  it("reports today's streaming spend and the open streams", async () => {
    const { app } = setup();
    const res = await app.request("/live/stats");
    expect(res.status).toBe(200);
    const stats = liveStatsSchema.parse(await res.json());
    expect(stats).toMatchObject({ messages: 0, credits: 0, upstream: "no_key", streams: 0 });
  });
});
