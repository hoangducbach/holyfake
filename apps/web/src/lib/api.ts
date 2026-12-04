import { type Candle, candleListSchema } from "@holyfake/core";
import axios, { isAxiosError } from "axios";
import type { z } from "zod";
import type { Market } from "@/data/types";
import { apiMarketListSchema, apiMarketSchema } from "./api-schema";
import { toMarket } from "./market-view";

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

/** Null while the API has no candles for this market, or does not serve them yet. */
export async function fetchCandles(id: string): Promise<Candle[] | null> {
  const list = await get(`/markets/${encodeURIComponent(id)}/candles`, candleListSchema);
  return list?.candles ?? null;
}
