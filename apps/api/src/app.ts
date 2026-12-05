import { config } from "@holyfake/config";
import {
  type ApiError,
  type CandleList,
  type FaucetResponse,
  type MarketList,
  PROOF_SHA256_HEADER,
} from "@holyfake/core";
import { getConnInfo } from "@hono/node-server/conninfo";
import { zValidator } from "@hono/zod-validator";
import { isAddress } from "@solana/kit";
import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { type Blockhash, createActionsApp } from "./blinks";
import type { ChainReader } from "./chain-reader";
import { buildChainViews } from "./chain-views";
import { createFaucetLimiter, type FaucetLimiter } from "./faucet-limiter";
import { createIpLimiter, type IpLimiter } from "./ip-limiter";
import { createLiveRoutes, type LiveDeps } from "./live-route";
import { ATTRIBUTION, toMarketResponse } from "./market-response";
import type { MarketRepo } from "./markets";
import { createTradeRoutes, type TradeDeps } from "./trades-route";

export type AppDeps = {
  checkDb: () => Promise<void>;
  webOrigin: string;
  /** The market routes are mounted only when a repository is given. */
  markets?: MarketRepo;
  /** Unix seconds. Injectable so tests control the clock. */
  now?: () => number;
  challengePeriodSec?: number;
  /** Chain reads for outcome prices and quote inputs. Absent: placeholder prices, null chain fields. */
  chain?: ChainReader;
  /** Sends the test USDC. null or absent: POST /faucet answers 503 faucet_off. */
  faucet?: FaucetMinter | null;
  faucetLimiter?: FaucetLimiter;
  /** A recent blockhash for the unsigned transactions of POST /actions/markets/:id/buy. */
  latestBlockhash?: () => Promise<Blockhash>;
  actionsLimiter?: IpLimiter;
  /** GET /markets/:id/live and GET /live/stats. Mounted with the market routes. */
  live?: LiveDeps;
  /** GET /markets/:id/trades and its stream. Mounted with the market routes. */
  trades?: TradeDeps;
};

/** One faucet grant: sent, or refused because the resolver wallet is too low to give anything. */
export type FaucetGrant =
  | { ok: true; signature: string; amountSol: number }
  | { ok: false; reason: "faucet_low_funds" };

export interface FaucetMinter {
  /** Mints config.faucet.amountUsdc to the wallet, plus SOL if it holds too little. */
  mint(wallet: string): Promise<FaucetGrant>;
}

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
  chain,
  faucet,
  faucetLimiter = createFaucetLimiter({ ...config.faucet, now }),
  latestBlockhash,
  actionsLimiter = createIpLimiter({ perMinute: config.blinks.perIpPerMinute, now }),
  live,
  trades,
}: AppDeps) {
  const app = new Hono();
  // Solana Actions must be callable from any origin (the spec's CORS rules), the rest of the API
  // only from the web. Each route group sets its own headers, so the web CORS skips the actions.
  const webCors = cors({ origin: webOrigin, exposeHeaders: [PROOF_SHA256_HEADER] });
  app.use(async (c, next) => (isActionsPath(c.req.path) ? next() : webCors(c, next)));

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
        const views = await buildChainViews(chain, rows);
        const responses = rows.map((row) =>
          toMarketResponse(row, nowSec, challengePeriodSec, views.get(row.id) ?? null),
        );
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
      const views = await buildChainViews(chain, [row]);
      return c.json(toMarketResponse(row, now(), challengePeriodSec, views.get(row.id) ?? null));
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

    if (live) app.route("/", createLiveRoutes({ live, markets, now, clientIp }));
    if (trades) app.route("/", createTradeRoutes({ trades, markets, now, clientIp }));

    /** The stored proof byte for byte: its sha256 is what goes on chain, so it must not be re-serialised. */
    app.route(
      "/",
      createActionsApp({
        markets,
        chain,
        now,
        challengePeriodSec,
        latestBlockhash,
        limiter: actionsLimiter,
        clientIp,
      }),
    );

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

  app.post("/faucet", async (c) => {
    const fail = (error: ApiError["error"], status: 400 | 502 | 503) => {
      const body: ApiError = { error };
      return c.json(body, status);
    };
    const body: unknown = await c.req.json().catch(() => null);
    const wallet = z.object({ wallet: z.string() }).safeParse(body);
    if (!wallet.success || !isAddress(wallet.data.wallet)) return fail("invalid_wallet", 400);
    if (!faucet) return fail("faucet_off", 503);

    // The socket address only: X-Forwarded-For is client-controlled, so it must not pick the bucket.
    const grant = faucetLimiter.acquire(wallet.data.wallet, clientIp(c));
    if (!grant.ok) {
      const body: ApiError = { error: "rate_limited", retryAfterSec: grant.retryAfterSec };
      return c.json(body, 429, { "Retry-After": String(grant.retryAfterSec) });
    }
    try {
      const result = await faucet.mint(wallet.data.wallet);
      if (!result.ok) {
        grant.release();
        return fail(result.reason, 503);
      }
      const ok: FaucetResponse = {
        signature: result.signature,
        amountUsdc: config.faucet.amountUsdc,
        amountSol: result.amountSol,
      };
      return c.json(ok);
    } catch (error) {
      grant.release();
      console.error(JSON.stringify({ msg: "faucet mint failed", error: String(error) }));
      return fail("faucet_failed", 502);
    }
  });

  return app;
}

function isActionsPath(path: string): boolean {
  return path === "/actions.json" || path === "/actions" || path.startsWith("/actions/");
}

function clientIp(c: Context): string {
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}
