import {
  buildTransactionMessage,
  buyInstructions,
  fromUsdc,
  type LmsrState,
} from "@holyfake/client";
import { config } from "@holyfake/config";
import type { ActionError, ActionGetResponse, ActionPostResponse } from "@holyfake/core";
import {
  address,
  compileTransaction,
  createNoopSigner,
  getBase64EncodedWireTransaction,
  isAddress,
} from "@solana/kit";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { actionIcon, BLINK_OUTCOMES, buildActionGet } from "./blink-action";
import { planBlinkBuy } from "./blink-plan";
import type { ChainReader } from "./chain-reader";
import { buildChainViews } from "./chain-views";
import type { IpLimiter } from "./ip-limiter";
import { toMarketResponse } from "./market-response";
import type { MarketRepo, MarketRow } from "./markets";

/**
 * Solana Actions (Blinks) for one market, per actions-spec 2.4
 * (https://github.com/solana-developers/solana-actions). GET describes the market with buy
 * buttons, POST returns an unsigned `user_buy` transaction for the wallet to sign. Nothing here
 * signs: the account in the request is fee payer and the only signer.
 */

export interface Blockhash {
  blockhash: string;
  lastValidBlockHeight: bigint;
}

export interface ActionsDeps {
  markets: MarketRepo;
  chain?: ChainReader | undefined;
  now: () => number;
  challengePeriodSec: number;
  /** Absent: POST answers 503. */
  latestBlockhash?: (() => Promise<Blockhash>) | undefined;
  limiter: IpLimiter;
  clientIp: (c: Context) => string;
}

/** Headers the spec requires for every action route, for any origin. Names from @solana/actions. */
const ACTION_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": config.blinks.actionVersion,
  "X-Blockchain-Ids": config.blinks.blockchainId,
} as const;

type ErrorStatus = 400 | 404 | 409 | 410 | 429 | 503;

const MSG = {
  notFound: "Market not found.",
  closed: "This market has closed.",
  notOpenYet: "This market has not opened yet.",
  notOnChain: "This market is not open for trading yet.",
  readFailed: "Could not read the market. Try again in a moment.",
  prepareFailed: "Could not prepare the transaction. Try again in a moment.",
  badAccount: "The account is not a valid Solana address.",
  badOutcome: "Choose hold, fake or miss.",
  badAmount: `Enter an amount between ${config.blinks.minUsdc} and ${config.blinks.maxUsdc} USDC.`,
  tooSmall: "That amount is too small to buy anything at the current price.",
} as const;

class ActionFailure extends Error {
  constructor(
    readonly status: ErrorStatus,
    message: string,
  ) {
    super(message);
  }
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
<rect width="256" height="256" rx="48" fill="#0f172a"/>
<path d="M40 190 L100 120 L140 150 L214 60" fill="none" stroke="#22c55e" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M170 60 H214 V104" fill="none" stroke="#22c55e" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const outcomeQuery = z.enum(["hold", "fake", "miss"]);
const amountQuery = z.string().regex(/^\d{1,9}(\.\d{1,6})?$/);

/** "5.049999", "5.05", "5.00" with at least two decimals and no further trailing zeros. */
function usdc(micro: bigint): string {
  const [whole = "0", frac = ""] = fromUsdc(micro).split(".");
  return `${whole}.${frac.replace(/0+$/, "").padEnd(2, "0")}`;
}

export function createActionsApp(deps: ActionsDeps): Hono {
  const { markets, chain, now, challengePeriodSec, latestBlockhash, limiter, clientIp } = deps;
  const app = new Hono();

  const withHeaders = async (c: Context, next: () => Promise<void>) => {
    await next();
    for (const [name, value] of Object.entries(ACTION_HEADERS)) c.res.headers.set(name, value);
  };
  app.use("/actions/*", withHeaders);
  app.use("/actions.json", withHeaders);
  app.options("/actions/*", (c) => c.body(null, 204));
  app.options("/actions.json", (c) => c.body(null, 204));

  const fail = (c: Context, e: ActionFailure) => {
    const body: ActionError = { message: e.message };
    return c.json(body, e.status);
  };

  /** The market row and its readable open account, or the ActionFailure that says why not. */
  async function loadOpenMarket(id: string) {
    if (!z.uuid().safeParse(id).success) throw new ActionFailure(404, MSG.notFound);
    const row = await markets.get(id);
    if (!row) throw new ActionFailure(404, MSG.notFound);
    if (row.state !== "open" || now() >= row.closeTs) throw new ActionFailure(410, MSG.closed);
    if (now() < row.openTs) throw new ActionFailure(409, MSG.notOpenYet);
    if (row.onchainAddress === null || !isAddress(row.onchainAddress)) {
      throw new ActionFailure(409, MSG.notOnChain);
    }
    const view = (await buildChainViews(chain, [row])).get(row.id);
    if (!view?.config) throw new ActionFailure(503, MSG.readFailed);
    if (!view.account) throw new ActionFailure(409, MSG.notOnChain);
    if (view.account.state.kind !== "open") throw new ActionFailure(410, MSG.closed);
    return { row: row as MarketRow & { onchainAddress: string }, view };
  }

  app.get("/actions/markets/:id", async (c) => {
    try {
      const { row, view } = await loadOpenMarket(c.req.param("id"));
      const origin = new URL(c.req.url).origin;
      const market = toMarketResponse(row, now(), challengePeriodSec, view);
      const icon = actionIcon(row.tokenImageUrl, `${origin}/actions/icon.svg`);
      const body: ActionGetResponse = buildActionGet(
        market,
        {
          origin,
          presetsUsdc: config.blinks.presetsUsdc,
          minUsdc: config.blinks.minUsdc,
          maxUsdc: config.blinks.maxUsdc,
        },
        icon,
      );
      return c.json(body);
    } catch (e) {
      if (e instanceof ActionFailure) return fail(c, e);
      throw e;
    }
  });

  app.post("/actions/markets/:id/buy", async (c) => {
    try {
      const grant = limiter.acquire(clientIp(c));
      if (!grant.ok) {
        const body: ActionError = {
          message: `Too many requests. Try again in ${grant.retryAfterSec} seconds.`,
        };
        return c.json(body, 429, { "Retry-After": String(grant.retryAfterSec) });
      }

      const outcome = outcomeQuery.safeParse(c.req.query("outcome"));
      if (!outcome.success) throw new ActionFailure(400, MSG.badOutcome);
      const amountText = amountQuery.safeParse(c.req.query("amount"));
      const amount = amountText.success ? Number(amountText.data) : Number.NaN;
      if (!(amount >= config.blinks.minUsdc && amount <= config.blinks.maxUsdc)) {
        throw new ActionFailure(400, MSG.badAmount);
      }
      const body: unknown = await c.req.json().catch(() => null);
      const parsed = z.object({ account: z.string() }).safeParse(body);
      if (!parsed.success || !isAddress(parsed.data.account)) {
        throw new ActionFailure(400, MSG.badAccount);
      }
      const account = parsed.data.account;

      const { row, view } = await loadOpenMarket(c.req.param("id"));
      const { account: market, config: onchain } = view;
      if (!market || !onchain || !chain) throw new ActionFailure(503, MSG.readFailed);

      const budget = BigInt(Math.round(amount * 1_000_000));
      if (budget > onchain.maxTradeAmount) {
        throw new ActionFailure(
          400,
          `The most you can trade at once is ${Number(onchain.maxTradeAmount) / 1_000_000} USDC.`,
        );
      }

      const picked = BLINK_OUTCOMES.find((o) => o.key === outcome.data);
      if (!picked) throw new ActionFailure(400, MSG.badOutcome);
      const state: LmsrState = { q: market.q, b: market.b, feeBps: onchain.feeBps };
      let plan: ReturnType<typeof planBlinkBuy>;
      try {
        plan = planBlinkBuy(
          state,
          picked.index,
          budget,
          onchain.maxTradeAmount,
          config.blinks.slippageBps,
        );
      } catch {
        throw new ActionFailure(503, MSG.prepareFailed);
      }
      if (!plan) throw new ActionFailure(400, MSG.tooSmall);

      let transaction: string;
      try {
        if (!latestBlockhash) throw new Error("no blockhash source");
        const latest = await latestBlockhash();
        const user = createNoopSigner(address(account));
        const instructions = await buyInstructions({
          user,
          market: address(row.onchainAddress),
          usdcMint: onchain.usdcMint,
          programId: chain.programId,
          outcome: picked.index,
          amount: plan.amount,
          maxCost: plan.maxCost,
        });
        transaction = getBase64EncodedWireTransaction(
          compileTransaction(buildTransactionMessage(user, instructions, latest)),
        );
      } catch (error) {
        console.error(JSON.stringify({ msg: "blink buy failed", error: String(error) }));
        throw new ActionFailure(503, MSG.prepareFailed);
      }

      const token = row.tokenSymbol ? `$${row.tokenSymbol}` : (row.tokenName ?? "the token");
      const response: ActionPostResponse = {
        type: "transaction",
        transaction,
        message:
          `Buy ${usdc(plan.amount)} ${picked.label} tokens of ${token} for about ${usdc(plan.total)} USDC ` +
          `(at most ${usdc(plan.maxCost)} USDC if the price moves). ` +
          `Each token pays 1 USDC if ${picked.label} turns out right. Devnet test USDC.`,
      };
      return c.json(response);
    } catch (e) {
      if (e instanceof ActionFailure) return fail(c, e);
      throw e;
    }
  });

  app.get("/actions/icon.svg", (c) =>
    c.body(ICON_SVG, 200, {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
    }),
  );

  /** The website path of a market maps to its action; the actions map to themselves. */
  app.get("/actions.json", (c) => {
    const origin = new URL(c.req.url).origin;
    return c.json({
      rules: [
        { pathPattern: "/markets/*", apiPath: `${origin}/actions/markets/*` },
        { pathPattern: "/actions/**", apiPath: "/actions/**" },
      ],
    });
  });

  return app;
}
