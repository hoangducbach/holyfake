import type { ApiError, LiveEnd, LiveStats } from "@holyfake/core";
import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { StreamGate } from "./live-core";
import type { HubEvent, LiveHub } from "./live-hub";
import { isOpen, type MarketRepo, type MarketRow } from "./markets";
import { sseSession } from "./sse";

export interface LiveDeps {
  hub: LiveHub;
  gate: StreamGate;
  /** How often a stream that is not live re-reads the polled price from Postgres. */
  pollSeconds: number;
  /** SSE comment interval, so proxies keep the stream open. */
  heartbeatSeconds: number;
  /** The server ends a stream after this long; the web reopens it only if the tab is visible. */
  maxStreamSeconds: number;
}

const idParams = z.object({ id: z.uuid() });
const RETRY_AFTER_SEC = 10;

/**
 * GET /markets/:id/live: Server-Sent Events with the price of the market's reference pool, live
 * from the hub when it can, else the resolver's polled price. GET /live/stats: today's spend.
 */
export function createLiveRoutes({
  live,
  markets,
  now,
  clientIp,
}: {
  live: LiveDeps;
  markets: MarketRepo;
  now: () => number;
  clientIp: (c: Context) => string;
}) {
  const app = new Hono();
  const { hub, gate } = live;

  app.get("/live/stats", (c) => {
    const body: LiveStats = { ...hub.stats(), streams: gate.open };
    return c.json(body);
  });

  app.get(
    "/markets/:id/live",
    zValidator("param", idParams, (result, c) => {
      if (!result.success) return c.json({ error: "invalid_id" } satisfies ApiError, 400);
    }),
    async (c) => {
      const id = c.req.valid("param").id;
      const market = await markets.get(id);
      if (!market) return c.json({ error: "not_found" } satisfies ApiError, 404);
      if (!isOpen(market, now())) return c.json({ error: "market_closed" } satisfies ApiError, 409);
      const ip = clientIp(c);
      if (!gate.tryOpen(ip)) {
        const body: ApiError = { error: "rate_limited", retryAfterSec: RETRY_AFTER_SEC };
        return c.json(body, 429, { "Retry-After": String(RETRY_AFTER_SEC) });
      }

      return streamSSE(c, async (stream) => {
        const pool = market.referencePool;
        let lastPollAt: number | null = null;
        const session = sseSession(stream, live.heartbeatSeconds);
        const { send } = session;
        const end = (reason: LiveEnd["reason"]) => session.end(reason);
        const sendPolled = (row: MarketRow) => {
          if (row.lastPrice === null || row.priceUpdatedAt === null) return;
          if (row.priceUpdatedAt === lastPollAt) return;
          lastPollAt = row.priceUpdatedAt;
          send("price", { price: row.lastPrice, t: row.priceUpdatedAt, source: "poll" });
        };
        const onHub = (event: HubEvent) => {
          if (event.type === "end") end(event.end.reason);
          else if (event.type === "price") send("price", event.price);
          else if (event.type === "candle") send("candle", event.candle);
          else send("status", event.status);
        };

        sendPolled(market);
        const unwatch = hub.watch(pool, onHub);
        const poll = setInterval(async () => {
          try {
            const row = await markets.get(id);
            if (!row || !isOpen(row, now())) return end("market_closed");
            if (hub.status(pool).mode !== "live") sendPolled(row);
          } catch {
            // Postgres hiccup: try again next tick; the stream stays open.
          }
        }, live.pollSeconds * 1000);
        const maxAge = setTimeout(() => end("max_duration"), live.maxStreamSeconds * 1000);

        await session.finished;
        clearInterval(poll);
        clearTimeout(maxAge);
        unwatch();
        gate.close(ip);
      });
    },
  );

  return app;
}
