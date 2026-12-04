import type { ApiError, MarketList } from "@holyfake/core";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { toMarketResponse } from "./market-response";
import type { MarketRepo } from "./markets";

export type AppDeps = {
  checkDb: () => Promise<void>;
  webOrigin: string;
  /** The market routes are mounted only when a repository is given. */
  markets?: MarketRepo;
  /** Unix seconds. Injectable so tests control the clock. */
  now?: () => number;
};

const idParams = z.object({ id: z.uuid() });

export function createApp({
  checkDb,
  webOrigin,
  markets,
  now = () => Math.floor(Date.now() / 1000),
}: AppDeps) {
  const app = new Hono();
  app.use(cors({ origin: webOrigin }));

  app.get("/health", async (c) => {
    try {
      await checkDb();
      return c.json({ status: "ok" });
    } catch {
      return c.json({ status: "unavailable" }, 503);
    }
  });

  if (markets) {
    app.get("/markets", async (c) => {
      const nowSec = now();
      const rows = await markets.listOpen(nowSec);
      const body: MarketList = {
        markets: rows
          .map((row) => toMarketResponse(row, nowSec))
          .sort((a, b) => a.closeTs - b.closeTs),
        serverTime: nowSec,
      };
      return c.json(body);
    });

    app.get(
      "/markets/:id",
      zValidator("param", idParams, (result, c) => {
        if (!result.success) {
          const body: ApiError = { error: "invalid_id" };
          return c.json(body, 400);
        }
      }),
      async (c) => {
        const row = await markets.get(c.req.valid("param").id);
        if (!row) {
          const body: ApiError = { error: "not_found" };
          return c.json(body, 404);
        }
        return c.json(toMarketResponse(row, now()));
      },
    );
  }

  return app;
}
