import {
  type Candle,
  candleListSchema,
  errorSchema,
  faucetResponseSchema,
  type Trade,
  tradesResponseSchema,
} from "@holyfake/core";
import axios, { isAxiosError } from "axios";
import { z } from "zod";
import type { Market } from "@/data/types";
import { apiMarketListSchema, apiMarketSchema } from "./api-schema";
import { toMarket } from "./market-view";
import { isShowable } from "./trades";

export const api = axios.create({ baseURL: process.env.NEXT_PUBLIC_API_URL, timeout: 10_000 });

/** Why a request failed, in the two ways a person can act on. */
export class ApiFailure extends Error {
  constructor(readonly kind: "unreachable" | "unreadable") {
    super(kind);
  }
}

async function get<S extends z.ZodType>(url: string, schema: S): Promise<z.output<S> | null> {
  let data: unknown;
  try {
    data = (await api.get(url)).data;
  } catch (error) {
    // The API answers 404 for an unknown id and 400 for one that is not a UUID. Both mean "no such thing".
    if (isAxiosError(error) && (error.response?.status === 404 || error.response?.status === 400)) {
      return null;
    }
    throw new ApiFailure("unreachable");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiFailure("unreadable");
  return parsed.data;
}

export async function fetchMarkets(state: "open" | "ended"): Promise<Market[]> {
  const list = await get(
    state === "open" ? "/markets" : "/markets?state=ended",
    apiMarketListSchema,
  );
  return (list?.markets ?? []).map(toMarket);
}

/** Null when there is no such market. */
export async function fetchMarket(id: string): Promise<Market | null> {
  const market = await get(`/markets/${encodeURIComponent(id)}`, apiMarketSchema);
  return market && toMarket(market);
}

export type FaucetResult =
  | { kind: "sent"; amountUsdc: number; amountSol: number | null; signature: string }
  | { kind: "rateLimited"; retryAfterSec: number }
  | { kind: "off" }
  | { kind: "failed" };

const faucetSent = faucetResponseSchema.extend({ amountSol: z.number().optional() });

/** Asks the API to send test USDC (and, when it does, a little devnet SOL) to `wallet`. */
export async function requestTestFunds(wallet: string): Promise<FaucetResult> {
  try {
    const parsed = faucetSent.safeParse((await api.post("/faucet", { wallet })).data);
    if (!parsed.success) return { kind: "failed" };
    const { amountUsdc, amountSol, signature } = parsed.data;
    return { kind: "sent", amountUsdc, amountSol: amountSol ?? null, signature };
  } catch (error) {
    const response = isAxiosError(error) ? error.response : undefined;
    const body = errorSchema.safeParse(response?.data);
    if (response?.status === 429) {
      return { kind: "rateLimited", retryAfterSec: body.data?.retryAfterSec ?? 3600 };
    }
    if (body.data?.error === "faucet_off") return { kind: "off" };
    return { kind: "failed" };
  }
}

/** Null while the API has no candles for this market, or does not serve them yet. */
export async function fetchCandles(id: string): Promise<Candle[] | null> {
  const list = await get(`/markets/${encodeURIComponent(id)}/candles`, candleListSchema);
  return list?.candles ?? null;
}

/** The market's trades, newest first. Empty while the API has none for it, or does not serve them yet. */
export async function fetchTrades(id: string): Promise<Trade[]> {
  const list = await get(`/markets/${encodeURIComponent(id)}/trades`, tradesResponseSchema);
  return (list?.trades ?? []).filter(isShowable);
}
