import {
  type Address,
  type Commitment,
  type GetMultipleAccountsApi,
  getBase64Encoder,
  type Rpc,
} from "@solana/kit";
import {
  CONFIG_DISCRIMINATOR,
  getConfigDecoder,
  getMarketDecoder,
  MARKET_DISCRIMINATOR,
  type MarketState,
} from "./generated";
import type { OutcomeIndex } from "./pda";

export type MultipleAccountsRpc = Rpc<GetMultipleAccountsApi>;

/** The market lifecycle as a plain tagged union. Outcome indexes: 0 MISS, 1 HOLD, 2 FAKE. */
export type MarketStatus =
  | { kind: "open" }
  | { kind: "proposed"; outcome: OutcomeIndex; challengeEndsAt: number }
  | { kind: "underReview" }
  | { kind: "finalized"; outcome: OutcomeIndex }
  | { kind: "voided" };

/** A Market account, decoded. Amounts stay bigint; timestamps are unix seconds as numbers. */
export interface MarketAccount {
  address: Address;
  tokenMint: Address;
  referencePool: Address;
  /** Opening price, USD × 10^18. */
  p0: bigint;
  /** Level K, USD × 10^18. */
  k: bigint;
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
  state: MarketStatus;
  /** sha256 hex. */
  openProofHash: string;
  /** sha256 hex of the settle proof; all zeros before a proposal. */
  settleProofHash: string;
  /** Settle price, USD × 10^18; 0 before a proposal. */
  settlePrice: bigint;
  /** LMSR liquidity, micro-USDC. */
  b: bigint;
  /** Net outcome tokens issued, micro-tokens, MISS, HOLD, FAKE. */
  q: [bigint, bigint, bigint];
  /** Prices frozen when the market left Open, Q64.64. */
  pClose: [bigint, bigint, bigint];
  reviewStartedAt: number;
}

export interface ConfigAccount {
  admin: Address;
  resolver: Address;
  usdcMint: Address;
  treasury: Address;
  feeBps: number;
  challengePeriodSec: number;
  /** Largest outcome-token amount one buy or sell may move, micro-tokens. */
  maxTradeAmount: bigint;
  resolveTimeoutSec: number;
  reviewTimeoutSec: number;
}

function startsWith(data: Uint8Array, prefix: ArrayLike<number>): boolean {
  if (data.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (data[i] !== prefix[i]) return false;
  return true;
}

const hex = (bytes: ArrayLike<number>): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

const triple = (values: readonly bigint[]): [bigint, bigint, bigint] => {
  const [a, b, c] = values;
  if (a === undefined || b === undefined || c === undefined) throw new Error("expected 3 values");
  return [a, b, c];
};

function toStatus(state: MarketState): MarketStatus {
  switch (state.__kind) {
    case "Open":
      return { kind: "open" };
    case "Proposed":
      return {
        kind: "proposed",
        outcome: state.outcome as OutcomeIndex,
        challengeEndsAt: Number(state.challengeEndsAt),
      };
    case "UnderReview":
      return { kind: "underReview" };
    case "Finalized":
      return { kind: "finalized", outcome: state.outcome as OutcomeIndex };
    case "Voided":
      return { kind: "voided" };
  }
}

export function decodeMarketAccount(address: Address, data: Uint8Array): MarketAccount {
  if (!startsWith(data, MARKET_DISCRIMINATOR))
    throw new Error(`${address} is not a Market account`);
  const m = getMarketDecoder().decode(data);
  return {
    address,
    tokenMint: m.tokenMint,
    referencePool: m.referencePool,
    p0: m.p0,
    k: m.k,
    kBps: m.kBps,
    durationSec: m.durationSec,
    openTs: Number(m.openTs),
    closeTs: Number(m.closeTs),
    state: toStatus(m.state),
    openProofHash: hex(m.openProofHash),
    settleProofHash: hex(m.settleProofHash),
    settlePrice: m.settlePrice,
    b: m.b,
    q: triple(m.q),
    pClose: triple(m.pClose),
    reviewStartedAt: Number(m.reviewStartedAt),
  };
}

export function decodeConfigAccount(data: Uint8Array): ConfigAccount {
  if (!startsWith(data, CONFIG_DISCRIMINATOR)) throw new Error("not a Config account");
  const c = getConfigDecoder().decode(data);
  return {
    admin: c.admin,
    resolver: c.resolver,
    usdcMint: c.usdcMint,
    treasury: c.treasury,
    feeBps: c.feeBps,
    challengePeriodSec: Number(c.challengePeriodSec),
    maxTradeAmount: c.maxTradeAmount,
    resolveTimeoutSec: Number(c.resolveTimeoutSec),
    reviewTimeoutSec: Number(c.reviewTimeoutSec),
  };
}

/** getMultipleAccounts accepts at most 100 addresses per call. */
const BATCH = 100;

/**
 * Raw data of many accounts, in input order, null where an account does not exist. One RPC call
 * per 100 addresses.
 */
export async function fetchAccountData(
  rpc: MultipleAccountsRpc,
  addresses: readonly Address[],
  commitment: Commitment = "confirmed",
): Promise<(Uint8Array | null)[]> {
  const out: (Uint8Array | null)[] = [];
  const base64 = getBase64Encoder();
  for (let i = 0; i < addresses.length; i += BATCH) {
    const { value } = await rpc
      .getMultipleAccounts(addresses.slice(i, i + BATCH), { encoding: "base64", commitment })
      .send();
    for (const account of value) {
      out.push(account === null ? null : (base64.encode(account.data[0]) as Uint8Array));
    }
  }
  return out;
}
