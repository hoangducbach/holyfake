import { describe, expect, it } from "vitest";
import {
  afterEnd,
  applyLiveEvent,
  initialLive,
  isLive,
  type LiveState,
  mergeCandle,
  mergeCandles,
  parseLiveEvent,
  reconnectDelayMs,
  withLivePrice,
} from "./live";

const candle = (t: number, c = "1") => ({ t, o: "1", h: "2", l: "0.5", c, v: "10" });
const price = (p: string, t: number, source: "ws" | "poll" = "ws") =>
  ({ name: "price", data: { price: p, t, source } }) as const;

describe("parseLiveEvent", () => {
  it("parses each event with its schema", () => {
    expect(parseLiveEvent("price", '{"price":"1.5","t":10,"source":"ws"}')).toEqual(
      price("1.5", 10),
    );
    expect(parseLiveEvent("status", '{"mode":"poll","reason":"connecting"}')).toEqual({
      name: "status",
      data: { mode: "poll", reason: "connecting" },
    });
    expect(parseLiveEvent("end", '{"reason":"max_duration"}')?.name).toBe("end");
    expect(parseLiveEvent("candle", '{"t":60,"o":"1","h":"2","l":"1","c":"2","v":"3"}')?.name).toBe(
      "candle",
    );
  });

  it("ignores what does not parse", () => {
    expect(parseLiveEvent("price", "not json")).toBeNull();
    expect(parseLiveEvent("price", '{"price":"abc","t":10,"source":"ws"}')).toBeNull();
    expect(parseLiveEvent("price", '{"price":"1","t":10,"source":"other"}')).toBeNull();
    expect(parseLiveEvent("status", '{"mode":"poll"}')).toBeNull();
    expect(parseLiveEvent("unknown", "{}")).toBeNull();
  });
});

describe("applyLiveEvent", () => {
  it("shows live only after a ws price arrives in live mode", () => {
    let s: LiveState = initialLive;
    s = applyLiveEvent(s, price("1", 10, "poll"));
    s = applyLiveEvent(s, { name: "status", data: { mode: "poll", reason: "connecting" } });
    expect(isLive(s)).toBe(false);
    s = applyLiveEvent(s, { name: "status", data: { mode: "live" } });
    expect(isLive(s)).toBe(false);
    s = applyLiveEvent(s, price("2", 11, "ws"));
    expect(isLive(s)).toBe(true);
    expect(s.price).toEqual({ price: "2", t: 11 });
  });

  it("drops the live flag when the stream falls back to polling", () => {
    let s = applyLiveEvent(initialLive, { name: "status", data: { mode: "live" } });
    s = applyLiveEvent(s, price("2", 11));
    s = applyLiveEvent(s, { name: "status", data: { mode: "poll", reason: "pool_limit" } });
    expect(isLive(s)).toBe(false);
  });

  it("keeps the newer price when an older one arrives", () => {
    let s = applyLiveEvent(initialLive, price("2", 20));
    s = applyLiveEvent(s, price("1", 10, "poll"));
    expect(s.price).toEqual({ price: "2", t: 20 });
  });

  it("upserts candles by t", () => {
    let s = applyLiveEvent(initialLive, { name: "candle", data: candle(60, "1") });
    s = applyLiveEvent(s, { name: "candle", data: candle(60, "3") });
    expect(s.candles).toEqual([candle(60, "3")]);
  });

  it("does nothing on end", () => {
    const s = applyLiveEvent(initialLive, price("2", 20));
    expect(applyLiveEvent(s, { name: "end", data: { reason: "max_duration" } })).toBe(s);
  });
});

describe("mergeCandle", () => {
  const base = [candle(60), candle(120), candle(180)];
  it("replaces the candle with the same t", () => {
    expect(mergeCandle(base, candle(180, "9"))).toEqual([
      candle(60),
      candle(120),
      candle(180, "9"),
    ]);
  });
  it("replaces an older minute without moving the rest", () => {
    expect(mergeCandle(base, candle(120, "9")).map((x) => x.c)).toEqual(["1", "9", "1"]);
  });
  it("appends a newer minute", () => {
    expect(mergeCandle(base, candle(240)).map((x) => x.t)).toEqual([60, 120, 180, 240]);
  });
  it("inserts an unknown older minute in order", () => {
    expect(mergeCandle([candle(60), candle(180)], candle(120)).map((x) => x.t)).toEqual([
      60, 120, 180,
    ]);
  });
  it("does not change its input", () => {
    mergeCandle(base, candle(180, "9"));
    expect(base[2]).toEqual(candle(180));
  });
});

describe("mergeCandles", () => {
  it("returns the same list when nothing streamed", () => {
    const base = [candle(60)];
    expect(mergeCandles(base, [])).toBe(base);
  });
  it("leaves null and undefined alone", () => {
    expect(mergeCandles(undefined, [candle(60)])).toBeUndefined();
    expect(mergeCandles(null, [candle(60)])).toBeNull();
  });
  it("lays streamed candles over the polled ones", () => {
    expect(mergeCandles([candle(60), candle(120)], [candle(120, "7"), candle(180)])).toEqual([
      candle(60),
      candle(120, "7"),
      candle(180),
    ]);
  });
});

describe("withLivePrice", () => {
  const market = { lastPrice: "1", priceUpdatedAt: 100 };
  it("takes a newer streamed price", () => {
    expect(withLivePrice(market, { price: "2", t: 101 })).toEqual({
      lastPrice: "2",
      priceUpdatedAt: 101,
    });
  });
  it("keeps a fresher poll over a stale stream", () => {
    expect(withLivePrice(market, { price: "2", t: 90 })).toBe(market);
    expect(withLivePrice(market, { price: "2", t: 100 })).toBe(market);
  });
  it("takes the stream when the market has no price", () => {
    expect(withLivePrice({ lastPrice: null, priceUpdatedAt: null }, { price: "2", t: 5 })).toEqual({
      lastPrice: "2",
      priceUpdatedAt: 5,
    });
  });
  it("keeps the market without a streamed price", () => {
    expect(withLivePrice(market, null)).toBe(market);
  });
});

describe("reconnectDelayMs", () => {
  it("grows from a few seconds and is capped", () => {
    const delays = [0, 1, 2, 3, 4, 5, 6, 50].map(reconnectDelayMs);
    expect(delays[0]).toBe(3000);
    for (let i = 1; i < delays.length; i++) {
      expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1] ?? 0);
    }
    expect(delays.at(-1)).toBe(60_000);
    expect(delays[1]).toBeGreaterThan(delays[0] ?? 0);
  });
});

describe("afterEnd", () => {
  it("never reopens a closed market", () => {
    expect(afterEnd("market_closed")).toBe("stop");
  });
  it("reopens after the other ends", () => {
    expect(afterEnd("max_duration")).toBe("reopen");
    expect(afterEnd("server_closing")).toBe("reopen");
  });
});
