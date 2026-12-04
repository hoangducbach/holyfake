import type {
  Market,
  MarketChain,
  Outcome,
  OutcomePrices,
  ReviewReason,
  Settlement,
} from "@/data/types";
import type { ApiMarket } from "./api-schema";
import { shortAddress } from "./format";

const outcomes: readonly Outcome[] = ["miss", "hold", "fake"];

function parseOutcome(value: string | null | undefined): Outcome | null {
  const lower = value?.toLowerCase();
  return outcomes.find((o) => o === lower) ?? null;
}

function parseReason(value: string | null | undefined): ReviewReason {
  return value === "gap" || value === "few_candles" ? value : "other";
}

/** Fake price ÷ Pumped price, where Pumped is Real pump plus Fake pump. */
function dumpChance({ hold, fake }: OutcomePrices): string | null {
  const pumped = Number(hold) + Number(fake);
  return pumped > 0 ? String(Number(fake) / pumped) : null;
}

/** The result of a settled market, or null while the API has not sent a complete one. */
function settlementOf(api: ApiMarket): Settlement | null {
  const outcome = parseOutcome(api.outcome);
  if (
    outcome === null ||
    api.settlePrice == null ||
    api.proposedAt == null ||
    api.claimableAt == null
  ) {
    return null;
  }
  const hasProof = api.proofUrl != null || api.proofSha256 != null;
  return {
    outcome,
    settlePrice: api.settlePrice,
    proposedAt: api.proposedAt,
    claimsOpenTs: api.claimableAt,
    proof: hasProof
      ? {
          proofUrl: api.proofUrl ?? null,
          proofHash: api.proofSha256 ?? null,
          programId: api.programId ?? undefined,
          marketAddress: api.onchainAddress ?? undefined,
        }
      : null,
  };
}

function chainOf(api: ApiMarket): MarketChain | null {
  const { onchainAddress, programId, usdcMint, mints } = api;
  if (!onchainAddress || !programId || !usdcMint || !mints) return null;
  return { address: onchainAddress, programId, usdcMint, mints };
}

/** The one place an API market becomes what the components draw. */
export function toMarket(api: ApiMarket): Market {
  const base = {
    id: api.id,
    token: {
      symbol: api.token.symbol ?? api.token.name ?? shortAddress(api.token.address),
      name: api.token.name ?? "",
      address: api.token.address,
      imageUrl: api.token.imageUrl,
    },
    poolAddress: api.referencePool,
    p0: api.p0,
    k: api.k,
    kBps: api.kBps,
    durationSec: api.durationSec,
    openTs: api.openTs,
    closeTs: api.closeTs,
    touchedAt: api.touchedAt,
    lastPrice: api.lastPrice,
    priceUpdatedAt: api.priceUpdatedAt,
    prices: api.outcomePrices,
    dumpChance: dumpChance(api.outcomePrices),
    chain: chainOf(api),
  };

  switch (api.state) {
    case "open":
      return { ...base, state: "open" };
    case "closed":
      return { ...base, state: "closed" };
    case "proposed":
    case "finalized": {
      const settlement = settlementOf(api);
      return settlement ? { ...base, state: api.state, settlement } : { ...base, state: "closed" };
    }
    case "under_review":
      return { ...base, state: "under_review", reason: parseReason(api.reviewReason) };
    case "voided":
      return { ...base, state: "voided", closingPrices: api.outcomePrices };
  }
}
