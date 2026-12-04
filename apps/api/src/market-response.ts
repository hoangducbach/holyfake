import type { Market } from "@holyfake/core";
import { dumpChance } from "@holyfake/core";
import type { MarketRow } from "./markets";
import { placeholderOutcomePrices } from "./outcome-prices";

export const ATTRIBUTION = {
  text: "Data by CoinGecko API",
  url: "https://www.coingecko.com/en/api",
} as const;

/** The one place a database row becomes an API market. */
export function toMarketResponse(
  row: MarketRow,
  nowSec: number,
  challengePeriodSec: number,
): Market {
  const outcomePrices = placeholderOutcomePrices();
  return {
    id: row.id,
    token: {
      address: row.tokenAddress,
      symbol: row.tokenSymbol,
      name: row.tokenName,
      imageUrl: row.tokenImageUrl,
    },
    referencePool: row.referencePool,
    p0: row.p0,
    k: row.k,
    kBps: row.kBps,
    durationSec: row.durationSec,
    openTs: row.openTs,
    closeTs: row.closeTs,
    timeLeftSec: Math.max(0, row.closeTs - nowSec),
    state: row.state,
    touchedAt: row.touchedAt,
    lastPrice: row.lastPrice,
    priceUpdatedAt: row.priceUpdatedAt,
    outcome: row.outcome,
    settlePrice: row.settlePrice,
    touched: row.touched,
    held: row.held,
    proposedAt: row.proposedAt,
    claimableAt: row.proposedAt === null ? null : row.proposedAt + challengePeriodSec,
    reviewReason: row.reviewReason,
    proofSha256: row.proofSha256,
    proofUrl: row.proofSha256 === null ? null : `/markets/${row.id}/proof`,
    outcomePrices,
    dumpChance: dumpChance({ hold: outcomePrices.hold, fake: outcomePrices.fake }),
    attribution: ATTRIBUTION,
  };
}
