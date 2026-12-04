import { address } from "@solana/kit";
import { describe, expect, it } from "vitest";
import {
  decodeConfigAccount,
  decodeMarketAccount,
  fetchAccountData,
  type MultipleAccountsRpc,
} from "./accounts";
import { getConfigEncoder, getMarketEncoder, type MarketArgs } from "./generated";

const MARKET = address("Cn21ugWevQtihRJZU3K6u9TRbW5JjQGgZiJTLU2tYeJk");
const TOKEN = address("So11111111111111111111111111111111111111112");
const POOL = address("9iEuP4ssRWvSCYSH1QMV6Fyt4bnTCTgBDpimkZmuYDDR");

function marketArgs(state: MarketArgs["state"]): MarketArgs {
  return {
    tokenMint: TOKEN,
    referencePool: POOL,
    p0: 1_500_000_000_000_000_000n,
    k: 1_875_000_000_000_000_000n,
    kBps: 2500,
    durationSec: 3600,
    openTs: 1_796_400_000n,
    closeTs: 1_796_403_600n,
    state,
    openProofHash: new Uint8Array(32).fill(0xab),
    settleProofHash: new Uint8Array(32).fill(0x01),
    settlePrice: 2_000_000_000_000_000_000n,
    b: 100_000_000n,
    q: [5n, -3n, 1_000_000n],
    pClose: [1n, 2n, 3n],
    reviewStartedAt: 0n,
    bump: 255,
    vaultBump: 254,
    mintBumps: new Uint8Array([253, 252, 251]),
  };
}

const encodeMarket = (state: MarketArgs["state"]) =>
  getMarketEncoder().encode(marketArgs(state)) as Uint8Array;

describe("decodeMarketAccount", () => {
  it("turns the account bytes into a plain object with numbers for timestamps", () => {
    const m = decodeMarketAccount(MARKET, encodeMarket({ __kind: "Open" }));
    expect(m).toEqual({
      address: MARKET,
      tokenMint: TOKEN,
      referencePool: POOL,
      p0: 1_500_000_000_000_000_000n,
      k: 1_875_000_000_000_000_000n,
      kBps: 2500,
      durationSec: 3600,
      openTs: 1_796_400_000,
      closeTs: 1_796_403_600,
      state: { kind: "open" },
      openProofHash: "ab".repeat(32),
      settleProofHash: "01".repeat(32),
      settlePrice: 2_000_000_000_000_000_000n,
      b: 100_000_000n,
      q: [5n, -3n, 1_000_000n],
      pClose: [1n, 2n, 3n],
      reviewStartedAt: 0,
    });
  });

  it("maps every lifecycle state, with the outcome as an index", () => {
    const decode = (s: MarketArgs["state"]) => decodeMarketAccount(MARKET, encodeMarket(s)).state;
    expect(decode({ __kind: "Proposed", outcome: 2, challengeEndsAt: 1_796_404_000n })).toEqual({
      kind: "proposed",
      outcome: 2,
      challengeEndsAt: 1_796_404_000,
    });
    expect(decode({ __kind: "UnderReview" })).toEqual({ kind: "underReview" });
    expect(decode({ __kind: "Finalized", outcome: 1 })).toEqual({ kind: "finalized", outcome: 1 });
    expect(decode({ __kind: "Voided" })).toEqual({ kind: "voided" });
  });

  it("refuses bytes that are not a Market account", () => {
    const bytes = encodeMarket({ __kind: "Open" });
    bytes[0] = (bytes[0] ?? 0) ^ 0xff;
    expect(() => decodeMarketAccount(MARKET, bytes)).toThrow(/not a Market/);
  });
});

describe("decodeConfigAccount", () => {
  it("reads fee, limits and the four keys", () => {
    const bytes = getConfigEncoder().encode({
      admin: TOKEN,
      resolver: POOL,
      usdcMint: MARKET,
      treasury: TOKEN,
      feeBps: 100,
      challengePeriodSec: 300n,
      maxTradeAmount: 100_000_000n,
      resolveTimeoutSec: 86_400n,
      reviewTimeoutSec: 172_800n,
      bump: 1,
      feeVaultBump: 2,
    }) as Uint8Array;
    expect(decodeConfigAccount(bytes)).toEqual({
      admin: TOKEN,
      resolver: POOL,
      usdcMint: MARKET,
      treasury: TOKEN,
      feeBps: 100,
      challengePeriodSec: 300,
      maxTradeAmount: 100_000_000n,
      resolveTimeoutSec: 86_400,
      reviewTimeoutSec: 172_800,
    });
  });
});

describe("fetchAccountData", () => {
  it("reads many accounts in batches of 100 and skips the missing ones", async () => {
    const calls: number[] = [];
    const data = Buffer.from(encodeMarket({ __kind: "Open" })).toString("base64");
    const rpc = {
      getMultipleAccounts: (addresses: unknown[]) => ({
        send: async () => {
          calls.push(addresses.length);
          return {
            value: addresses.map((_, i) =>
              i % 2 === 0 ? { data: [data, "base64"] as const } : null,
            ),
          };
        },
      }),
    } as unknown as MultipleAccountsRpc;
    const addresses = Array.from({ length: 150 }, () => MARKET);
    const found = await fetchAccountData(rpc, addresses);
    expect(calls).toEqual([100, 50]);
    expect(found.filter((a) => a !== null)).toHaveLength(75);
    expect(found[0]).toBeInstanceOf(Uint8Array);
    expect(found[1]).toBeNull();
  });
});
