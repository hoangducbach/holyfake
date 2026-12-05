import type { ApiError, TradeEnd, TradesResponse } from "@holyfake/core";
import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { StreamGate } from "./live-core";
import { isOpen, type MarketRepo } from "./markets";
import type { TradeStore } from "./pg-trades";
import { sseSession } from "./sse";
import type { TradeHub, TradeHubEvent } from "./trades-hub";

export interface TradeDeps {
  hub: TradeHub;
  store: Pick<TradeStore, "latest">;
  gate: StreamGate;
  pageSize: number;
  /** How often an open stream re-reads the market to notice that trading closed. */
  pollSeconds: number;
  heartbeatSeconds: number;
  maxStreamSeconds: number;
}

const idParams = z.object({ id: z.uuid() });
const RETRY_AFTER_SEC = 10;

/**
 * GET /markets/:id/trades: the newest trades, after polling the chain if the market was not
 * polled lately. GET /markets/:id/trades/stream: Server-Sent Events, one `trade` per new trade.
 */
export function createTradeRoutes({
  trades,
  markets,
  now,
  clientIp,
}: {
  trades: TradeDeps;
  markets: MarketRepo;
  now: () => number;
  clientIp: (c: Context) => string;
}) {
  const app = new Hono();
  const { hub, store, gate } = trades;
  const validId = zValidator("param", idParams, (result, c) => {
    if (!result.success) return c.json({ error: "invalid_id" } satisfies ApiError, 400);
  });

  app.get("/markets/:id/trades", validId, async (c) => {
    const id = c.req.valid("param").id;
    const market = await markets.get(id);
    if (!market) return c.json({ error: "not_found" } satisfies ApiError, 404);
    if (!market.onchainAddress) return c.json({ trades: [] } satisfies TradesResponse);
    await hub.refresh({ id, address: market.onchainAddress });
    const body: TradesResponse = { trades: await store.latest(id, trades.pageSize) };
    return c.json(body);
  });

  app.get("/markets/:id/trades/stream", validId, async (c) => {
    const id = c.req.valid("param").id;
    const market = await markets.get(id);
    if (!market) return c.json({ error: "not_found" } satisfies ApiError, 404);
    const address = market.onchainAddress;
    // No trades can come: the stream says so and closes, without taking a slot.
    if (!address || !isOpen(market, now())) {
      return streamSSE(c, async (stream) => {
        const end: TradeEnd = { reason: "market_closed" };
        await stream.writeSSE({ event: "end", data: JSON.stringify(end) });
      });
    }
    const ip = clientIp(c);
    if (!gate.tryOpen(ip)) {
      const body: ApiError = { error: "rate_limited", retryAfterSec: RETRY_AFTER_SEC };
      return c.json(body, 429, { "Retry-After": String(RETRY_AFTER_SEC) });
    }

    return streamSSE(c, async (stream) => {
      const session = sseSession(stream, trades.heartbeatSeconds);
      let ended = false;
      const end = (reason: TradeEnd["reason"]) => {
        if (ended) return;
        ended = true;
        session.end(reason);
      };
      const onHub = (event: TradeHubEvent) => {
        if (ended) return;
        if (event.type === "end") end(event.end.reason);
        else session.send("trade", event.trade);
      };

      const unwatch = hub.watch({ id, address }, onHub);
      const poll = setInterval(async () => {
        try {
          const row = await markets.get(id);
          if (!row || !isOpen(row, now())) end("market_closed");
        } catch {
          // Postgres hiccup: try again next tick; the stream stays open.
        }
      }, trades.pollSeconds * 1000);
      const maxAge = setTimeout(() => end("max_duration"), trades.maxStreamSeconds * 1000);

      await session.finished;
      clearInterval(poll);
      clearTimeout(maxAge);
      unwatch();
      gate.close(ip);
    });
  });

  return app;
}
