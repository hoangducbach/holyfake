import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Connect,
  createLiveHub,
  type HubEvent,
  type LiveHubLimits,
  type UpstreamHandlers,
} from "./live-hub";

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const limits: LiveHubLimits = {
  graceSeconds: 30,
  creditsPerDay: 3000,
  creditsPerMessage: 0.1,
  maxPools: 4,
  backoff: { baseMs: 1000, maxMs: 60_000 },
  staleSeconds: 30,
  refusedRetrySeconds: 3600,
};

interface FakeSocket {
  h: UpstreamHandlers;
  sent: { command: string; identifier: string; data?: string }[];
  closed: boolean;
}

function fakeUpstream() {
  const sockets: FakeSocket[] = [];
  const connect: Connect = (h) => {
    const socket: FakeSocket = { h, sent: [], closed: false };
    sockets.push(socket);
    return {
      send: (text) => socket.sent.push(JSON.parse(text)),
      close: () => {
        socket.closed = true;
      },
    };
  };
  return { connect, sockets, last: () => sockets[sockets.length - 1] as FakeSocket };
}

/** The upstream accepts the connection and confirms the OnchainOHLCV channel. */
function accept(s: FakeSocket) {
  s.h.onOpen();
  s.h.onText('{"code":3000,"message":"Connection established","uuid":"u"}');
  s.h.onText('{"type":"welcome","sid":"u"}');
  s.h.onText('{"type":"confirm_subscription","identifier":"{\\"channel\\":\\"OnchainOHLCV\\"}"}');
}

/** Pools named in set_pools / unset_pools messages, in order. */
function poolOps(s: FakeSocket) {
  return s.sent
    .filter((m) => m.command === "message" && m.data)
    .map((m) => {
      const data = JSON.parse(m.data as string);
      return { action: data.action, pools: data["network_id:pool_addresses"] };
    });
}

const candle = (pool: string, c: number, t = 1_796_400_000) =>
  JSON.stringify({
    ch: "G3",
    n: "solana",
    pa: pool,
    to: "base",
    i: "1m",
    o: 1,
    h: 2,
    l: 0.5,
    c,
    v: 10,
    t,
  });

function watcher(hub: ReturnType<typeof createLiveHub>, pool: string) {
  const events: HubEvent[] = [];
  const stop = hub.watch(pool, (e) => events.push(e));
  return { events, stop };
}

const statuses = (events: HubEvent[]) =>
  events.filter((e) => e.type === "status").map((e) => (e.type === "status" ? e.status : null));

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("live hub", () => {
  it("opens one upstream socket for the first viewer and streams the pool's price", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {} });
    const a = watcher(hub, "PoolA");
    expect(up.sockets).toHaveLength(1);
    accept(up.last());
    expect(up.last().sent[0]).toEqual({
      command: "subscribe",
      identifier: '{"channel":"OnchainOHLCV"}',
    });
    expect(poolOps(up.last())).toEqual([{ action: "set_pools", pools: ["solana:PoolA"] }]);

    up.last().h.onText(candle("PoolA", 2.5e-7));
    expect(a.events.filter((e) => e.type !== "status")).toEqual([
      {
        type: "candle",
        candle: { t: 1_796_400_000, o: "1", h: "2", l: "0.5", c: "0.00000025", v: "10" },
      },
      { type: "price", price: { price: "0.00000025", t: T0 / 1000, source: "ws" } },
    ]);
    expect(statuses(a.events)).toEqual([{ mode: "poll", reason: "connecting" }, { mode: "live" }]);
    hub.close();
  });

  it("forwards a late update of an older candle as a candle but not as the price", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {} });
    const a = watcher(hub, "PoolA");
    accept(up.last());
    up.last().h.onText(candle("PoolA", 2, 1_796_400_060));
    up.last().h.onText(candle("PoolA", 1, 1_796_400_000));
    const prices = a.events.flatMap((e) => (e.type === "price" ? [e.price.price] : []));
    const candles = a.events.flatMap((e) => (e.type === "candle" ? [e.candle.t] : []));
    expect(prices).toEqual(["2"]);
    expect(candles).toEqual([1_796_400_060, 1_796_400_000]);
    hub.close();
  });

  it("shares the pool subscription and the socket between viewers", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {} });
    const a = watcher(hub, "PoolA");
    accept(up.last());
    const b = watcher(hub, "PoolA");
    const c = watcher(hub, "PoolB");
    expect(up.sockets).toHaveLength(1);
    expect(poolOps(up.last())).toEqual([
      { action: "set_pools", pools: ["solana:PoolA"] },
      { action: "set_pools", pools: ["solana:PoolB"] },
    ]);
    up.last().h.onText(candle("PoolA", 3));
    expect(a.events.some((e) => e.type === "price")).toBe(true);
    expect(b.events.some((e) => e.type === "price")).toBe(true);
    expect(c.events.some((e) => e.type === "price")).toBe(false);
    hub.close();
  });

  it("unsubscribes after the grace period once the last viewer leaves, then closes the socket", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {} });
    const a = watcher(hub, "PoolA");
    const b = watcher(hub, "PoolA");
    accept(up.last());
    a.stop();
    b.stop();
    vi.advanceTimersByTime(29_000);
    expect(poolOps(up.last())).toHaveLength(1);
    expect(up.last().closed).toBe(false);
    vi.advanceTimersByTime(2_000);
    expect(poolOps(up.last())[1]).toEqual({ action: "unset_pools", pools: ["solana:PoolA"] });
    expect(up.last().closed).toBe(true);
    up.last().h.onClose({ code: 1000 });
    vi.advanceTimersByTime(120_000);
    expect(up.sockets).toHaveLength(1);
    hub.close();
  });

  it("without a key it never connects and tells viewers it polls", () => {
    const hub = createLiveHub({ connect: null, limits, log: () => {} });
    const a = watcher(hub, "PoolA");
    expect(statuses(a.events)).toEqual([{ mode: "poll", reason: "no_key" }]);
    expect(hub.stats().upstream).toBe("no_key");
    hub.close();
  });

  it("reconnects with backoff after a drop and resubscribes every pool", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {}, random: () => 1 });
    const a = watcher(hub, "PoolA");
    watcher(hub, "PoolB");
    accept(up.last());
    up.last().h.onClose({ code: 1006 });
    expect(statuses(a.events).at(-1)).toEqual({ mode: "poll", reason: "connecting" });
    vi.advanceTimersByTime(999);
    expect(up.sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(up.sockets).toHaveLength(2);
    // The second attempt fails before opening: the wait doubles.
    up.last().h.onClose({ code: 1006 });
    vi.advanceTimersByTime(1999);
    expect(up.sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(up.sockets).toHaveLength(3);
    accept(up.last());
    expect(poolOps(up.last())).toEqual([
      { action: "set_pools", pools: ["solana:PoolA", "solana:PoolB"] },
    ]);
    expect(statuses(a.events).at(-1)).toEqual({ mode: "live" });
    hub.close();
  });

  it("stops the upstream when the day's credits are spent and resumes the next UTC day", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({
      connect: up.connect,
      limits: { ...limits, creditsPerDay: 0.5 },
      log: () => {},
    });
    const a = watcher(hub, "PoolA");
    accept(up.last()); // three replies counted
    up.last().h.onText(candle("PoolA", 1));
    expect(up.last().closed).toBe(false);
    up.last().h.onText(candle("PoolA", 1));
    expect(up.last().closed).toBe(true);
    expect(statuses(a.events).at(-1)).toEqual({ mode: "poll", reason: "budget_spent" });
    expect(hub.stats()).toMatchObject({ messages: 5, credits: 0.5, budgetSpent: true });

    vi.advanceTimersByTime(13 * 3_600_000);
    expect(up.sockets).toHaveLength(1);
    vi.advanceTimersByTime(3_600_000);
    expect(up.sockets).toHaveLength(2);
    expect(hub.stats()).toMatchObject({ messages: 0, budgetSpent: false });
    hub.close();
  });

  it("a refused handshake stops the upstream for an hour", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {} });
    const a = watcher(hub, "PoolA");
    up.last().h.onClose({ code: 1006, httpStatus: 403 });
    expect(statuses(a.events).at(-1)).toEqual({ mode: "poll", reason: "refused" });
    vi.advanceTimersByTime(3_599_000);
    expect(up.sockets).toHaveLength(1);
    vi.advanceTimersByTime(2_000);
    expect(up.sockets).toHaveLength(2);
    hub.close();
  });

  it("drops a socket that has gone silent and opens a new one", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {}, random: () => 1 });
    watcher(hub, "PoolA");
    accept(up.last());
    vi.advanceTimersByTime(20_000);
    up.last().h.onAlive();
    vi.advanceTimersByTime(29_000);
    expect(up.last().closed).toBe(false);
    vi.advanceTimersByTime(2_000);
    expect(up.sockets[0]?.closed).toBe(true);
    up.sockets[0]?.h.onClose({ code: 1006 });
    vi.advanceTimersByTime(1_000);
    expect(up.sockets).toHaveLength(2);
    hub.close();
  });

  it("serves a pool beyond maxPools from polling until a slot frees", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({
      connect: up.connect,
      limits: { ...limits, maxPools: 1 },
      log: () => {},
    });
    const a = watcher(hub, "PoolA");
    accept(up.last());
    const b = watcher(hub, "PoolB");
    expect(statuses(b.events)).toEqual([{ mode: "poll", reason: "pool_limit" }]);
    a.stop();
    vi.advanceTimersByTime(1_000);
    expect(statuses(b.events).at(-1)).toEqual({ mode: "live" });
    expect(poolOps(up.last()).slice(1)).toEqual([
      { action: "unset_pools", pools: ["solana:PoolA"] },
      { action: "set_pools", pools: ["solana:PoolB"] },
    ]);
    hub.close();
  });

  it("reports the day's messages and credits", () => {
    const up = fakeUpstream();
    const hub = createLiveHub({ connect: up.connect, limits, log: () => {} });
    watcher(hub, "PoolA");
    accept(up.last());
    for (let i = 0; i < 7; i++) up.last().h.onText(candle("PoolA", 1));
    expect(hub.stats()).toMatchObject({
      day: "2026-12-05",
      messages: 10,
      credits: 1,
      creditsPerDay: 3000,
      budgetSpent: false,
      upstream: "open",
      pools: [{ pool: "PoolA", viewers: 1, subscribed: true }],
    });
    hub.close();
  });
});
