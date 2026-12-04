import { type ConfigAccount, fromUsdc, lmsrPrices, type MarketAccount } from "@holyfake/client";
import type { Market, OutcomePrices } from "@holyfake/core";
import { dumpChance } from "@holyfake/core";
import type { MarketRow } from "./markets";
import { placeholderOutcomePrices } from "./outcome-prices";

export const ATTRIBUTION = {
  text: "Data by CoinGecko API",
  url: "https://www.coingecko.com/en/api",
} as const;

/** What the chain says about one market row. account and config are null when they could not be read. */
export interface MarketChain {
  onchainAddress: string;
  programId: string;
  mints: { miss: string; hold: string; fake: string };
  account: MarketAccount | null;
  config: ConfigAccount | null;
}

const Q64_MASK = (1n << 64n) - 1n;
const PRICE_DIGITS = 6;
const PRICE_ONE = 10n ** BigInt(PRICE_DIGITS);

/**
 * LMSR prices from the account's q and b, as 6-decimal strings that add up to exactly 1: each Q64
 * price is floored to micro-units (fromUsdc prints 6 decimals), then the missing
 * micro-units go to the prices with the largest dropped fraction. Flooring alone leaves the
 * printed sum up to 3e-6 short. null if the account holds values the LMSR refuses.
 */
function chainPrices(account: MarketAccount): OutcomePrices | null {
  let prices: [bigint, bigint, bigint];
  try {
    prices = lmsrPrices(account.q, account.b);
  } catch {
    return null;
  }
  const micro = prices.map((p) => (p * PRICE_ONE) >> 64n);
  const byFraction = prices
    .map((p, i) => ({ i, fraction: (p * PRICE_ONE) & Q64_MASK }))
    .sort((a, b) => (a.fraction === b.fraction ? a.i - b.i : a.fraction > b.fraction ? -1 : 1));
  let missing = Number(PRICE_ONE - micro.reduce((a, b) => a + b, 0n));
  for (const { i } of byFraction) {
    if (missing-- <= 0) break;
    micro[i] = (micro[i] ?? 0n) + 1n;
  }
  const [miss = 0n, hold = 0n, fake = 0n] = micro;
  return { miss: fromUsdc(miss), hold: fromUsdc(hold), fake: fromUsdc(fake) };
}

/** The one place a database row (and, when read, its chain account) becomes an API market. */
export function toMarketResponse(
  row: MarketRow,
  nowSec: number,
  challengePeriodSec: number,
  chain: MarketChain | null = null,
): Market {
  const account = chain?.account ?? null;
  // PLACEHOLDER: used only when chain reads are off, the account could not be read, or its
  // prices cannot be computed. Real markets with a readable account never reach it.
  const outcomePrices = (account && chainPrices(account)) ?? placeholderOutcomePrices();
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
    onchainAddress: chain?.onchainAddress ?? null,
    mints: chain?.mints ?? null,
    programId: chain?.programId ?? null,
    usdcMint: chain?.config?.usdcMint ?? null,
    liquidityB: account ? account.b.toString() : null,
    feeBps: chain?.config?.feeBps ?? null,
    q: account ? [account.q[0].toString(), account.q[1].toString(), account.q[2].toString()] : null,
  };
}
