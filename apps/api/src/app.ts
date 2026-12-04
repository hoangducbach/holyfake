import { config } from "@holyfake/config";
import {
  type ApiError,
  type CandleList,
  type MarketList,
  PROOF_SHA256_HEADER,
} from "@holyfake/core";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { ATTRIBUTION, toMarketResponse } from "./market-response";
import type { MarketRepo } from "./markets";

export type AppDeps = {
  checkDb: () => Promise<void>;
  webOrigin: string;
  /** The market routes are mounted only when a repository is given. */
  markets?: MarketRepo;
  /** Unix seconds. Injectable so tests control the clock. */
  now?: () => number;
  challengePeriodSec?: number;
};

const idParams = z.object({ id: z.uuid() });
const listQuery = z.object({ state: z.enum(["open", "ended"]).default("open") });

/** The chart starts with the 5 minutes P0 was computed from. */
const CANDLES_BEFORE_OPEN_SEC = 5 * 60;

export function createApp({
  checkDb,
  webOrigin,
  markets,
  now = () => Math.floor(Date.now() / 1000),
  challengePeriodSec = config.settle.challengePeriodSec,
}: AppDeps) {
  const app = new Hono();
  app.use(cors({ origin: webOrigin, exposeHeaders: [PROOF_SHA256_HEADER] }));

  app.get("/health", async (c) => {
    try {
      await checkDb();
      return c.json({ status: "ok" });
    } catch {
      return c.json({ status: "unavailable" }, 503);
    }
  });

  if (markets) {
    const invalidId = (
      result: { success: boolean },
      c: { json: (body: ApiError, status: 400) => Response },
    ) => {
      if (!result.success) return c.json({ error: "invalid_id" }, 400);
    };

    app.get(
      "/markets",
      zValidator("query", listQuery, (result, c) => {
        if (!result.success) {
          const body: ApiError = { error: "invalid_query" };
          return c.json(body, 400);
        }
      }),
      async (c) => {
        const nowSec = now();
        const ended = c.req.valid("query").state === "ended";
        const rows = ended ? await markets.listEnded(nowSec) : await markets.listOpen(nowSec);
        const responses = rows.map((row) => toMarketResponse(row, nowSec, challengePeriodSec));
        const body: MarketList = {
          markets: responses.sort((a, b) =>
            ended ? b.closeTs - a.closeTs : a.closeTs - b.closeTs,
          ),
          serverTime: nowSec,
        };
        return c.json(body);
      },
    );

    app.get("/markets/:id", zValidator("param", idParams, invalidId), async (c) => {
      const row = await markets.get(c.req.valid("param").id);
      if (!row) {
        const body: ApiError = { error: "not_found" };
        return c.json(body, 404);
      }
      return c.json(toMarketResponse(row, now(), challengePeriodSec));
    });

    app.get("/markets/:id/candles", zValidator("param", idParams, invalidId), async (c) => {
      const row = await markets.get(c.req.valid("param").id);
      if (!row) {
        const body: ApiError = { error: "not_found" };
        return c.json(body, 404);
      }
      const candles = await markets.candles(
        row.referencePool,
        row.openTs - CANDLES_BEFORE_OPEN_SEC,
        Math.min(now(), row.closeTs),
      );
      const body: CandleList = { candles, attribution: ATTRIBUTION };
      return c.json(body);
    });

    /** The stored proof byte for byte: its sha256 is what goes on chain, so it must not be re-serialised. */
    app.get("/markets/:id/proof", zValidator("param", idParams, invalidId), async (c) => {
      const proof = await markets.proof(c.req.valid("param").id);
      if (!proof) {
        const body: ApiError = { error: "not_found" };
        return c.json(body, 404);
      }
      return c.body(proof.json, 200, {
        "content-type": "application/json",
        [PROOF_SHA256_HEADER]: proof.sha256,
      });
    });
  }

  return app;
}
