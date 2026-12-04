import type { PoolFacts, TokenInfo } from "./types";

/** Structural slices of the SDK responses: only what we read, so tests need no full payloads. */
export interface RawPool {
  attributes: {
    address: string;
    reserve_in_usd?: string | null;
    volume_usd?: { h1?: string };
    pool_created_at?: string;
  };
  relationships: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

export interface RawTokenInfo {
  attributes: {
    symbol?: string;
    name?: string;
    image_url?: string | null;
    mint_authority?: string | null;
    freeze_authority?: string | null;
    is_honeypot?: boolean | string;
    launchpad_details?: {
      completed?: boolean;
      graduation_percentage?: number;
    };
  };
}

const NETWORK_PREFIX = "solana_";

function tokenAddress(id: string | undefined): string | null {
  if (!id) return null;
  return id.startsWith(NETWORK_PREFIX) ? id.slice(NETWORK_PREFIX.length) : id;
}

export function parsePool(raw: RawPool): PoolFacts | null {
  const baseToken = tokenAddress(raw.relationships.base_token?.data?.id);
  const quoteToken = tokenAddress(raw.relationships.quote_token?.data?.id);
  if (!baseToken || !quoteToken) return null;
  const created = Date.parse(raw.attributes.pool_created_at ?? "");
  return {
    address: raw.attributes.address,
    baseToken,
    quoteToken,
    dex: raw.relationships.dex?.data?.id ?? "",
    reserveUsd: raw.attributes.reserve_in_usd ?? null,
    volumeH1Usd: raw.attributes.volume_usd?.h1 ?? null,
    createdAtSec: Number.isNaN(created) ? null : created / 1000,
  };
}

export function parseTokenInfo(raw: RawTokenInfo): TokenInfo {
  const a = raw.attributes;
  return {
    symbol: a.symbol ?? null,
    name: a.name ?? null,
    imageUrl: a.image_url ?? null,
    safety: {
      mint_authority: a.mint_authority,
      freeze_authority: a.freeze_authority,
      is_honeypot: a.is_honeypot,
      launchpad_details: a.launchpad_details,
    },
  };
}
