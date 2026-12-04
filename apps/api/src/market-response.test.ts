import type { MarketAccount } from "@holyfake/client";
import { marketSchema } from "@holyfake/core";
import { describe, expect, it } from "vitest";
import { type MarketChain, toMarketResponse } from "./market-response";
import type { MarketRow } from "./markets";
import { placeholderOutcomePrices } from "./outcome-prices";

const NOW = 1_800_000_000;
const ONCHAIN = "HMfkKqkN6FQidmCQEWsgZwsL3bfbumdnoc1WG6G2Xqve";
const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW";

function row(over: Partial<MarketRow> = {}): MarketRow {
  return {
    id: "0b8f1c1e-2c1a-4f0e-9d51-0a8f3d6a1111",
    onchainAddress: ONCHAIN,
    tokenAddress: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
    tokenSymbol: "QI",
    tokenName: "Quantum Inu",
    tokenImageUrl: null,
    referencePool: "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
    p0: "0.001",
    k: "0.00125",
    kBps: 2500,
    durationSec: 3600,
    openTs: NOW - 600,
    closeTs: NOW + 3000,
    state: "open",
    touchedAt: null,
    lastPrice: null,
    priceUpdatedAt: null,
    outcome: null,
    settlePrice: null,
    touched: null,
    held: null,
    proposedAt: null,
    reviewReason: null,
    proofSha256: null,
    ...over,
  };
}

const MINTS = {
  miss: "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi",
  hold: "5vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi",
  fake: "6vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi",
};
const USDC = "UsdcMint1111111111111111111111111111111111";

function chain(q: [bigint, bigint, bigint], b = 100_000_000n): MarketChain {
  return {
    onchainAddress: ONCHAIN,
    programId: PROGRAM,
    mints: MINTS,
    account: { b, q } as unknown as MarketAccount,
    config: { feeBps: 100, usdcMint: USDC } as never,
  };
}

describe("toMarketResponse prices", () => {
  it("quotes an even book at one third each, summing to 1 within 1e-6", () => {
    const m = toMarketResponse(row(), NOW, 300, chain([0n, 0n, 0n]));
    expect(Object.values(m.outcomePrices).sort()).toEqual(["0.333333", "0.333333", "0.333334"]);
    const sum = Object.values(m.outcomePrices).reduce((a, p) => a + Number(p), 0);
    expect(Math.abs(sum - 1)).toBeLessThanOrEqual(1e-6);
  });

  it("rounds so the printed prices add up to exactly 1, not three floors short of it", () => {
    for (const q of [
      [278_979_964n, 55_008_804n, 104_724_617n],
      [0n, 0n, 0n],
      [7n, 3n, 11n],
    ] as [bigint, bigint, bigint][]) {
      const m = toMarketResponse(row(), NOW, 300, chain(q));
      const micro = Object.values(m.outcomePrices).map((p) => Math.round(Number(p) * 1e6));
      expect(micro.reduce((a, b) => a + b, 0)).toBe(1_000_000);
    }
  });

  it("moves the price toward the outcome with more tokens issued, and derives dumpChance from it", () => {
    const m = toMarketResponse(row(), NOW, 300, chain([0n, 100_000_000n, 0n]));
    expect(Number(m.outcomePrices.hold)).toBeCloseTo(0.576117, 5);
    expect(Number(m.outcomePrices.miss)).toBeCloseTo(0.211941, 5);
    expect(Number(m.dumpChance)).toBeCloseTo(0.211941 / (0.576117 + 0.211941), 4);
  });

  it("exposes what the web needs to quote locally", () => {
    const m = toMarketResponse(row(), NOW, 300, chain([5n, 0n, 7n]));
    expect(m).toMatchObject({
      onchainAddress: ONCHAIN,
      mints: MINTS,
      programId: PROGRAM,
      usdcMint: USDC,
      liquidityB: "100000000",
      feeBps: 100,
      q: ["5", "0", "7"],
    });
    expect(marketSchema.safeParse(m).success).toBe(true);
  });
});

describe("toMarketResponse without a chain read", () => {
  it("keeps the placeholder prices and nulls every chain field when chain reads are off", () => {
    const m = toMarketResponse(row(), NOW, 300);
    expect(m.outcomePrices).toEqual(placeholderOutcomePrices());
    expect(m).toMatchObject({
      onchainAddress: null,
      mints: null,
      programId: null,
      usdcMint: null,
      liquidityB: null,
      feeBps: null,
      q: null,
    });
  });

  it("keeps the placeholder prices but still gives the mints when the account could not be read", () => {
    const m = toMarketResponse(row(), NOW, 300, {
      ...chain([0n, 0n, 0n]),
      account: null,
      config: null,
    });
    expect(m.outcomePrices).toEqual(placeholderOutcomePrices());
    expect(m.mints).toEqual(MINTS);
    expect(m.onchainAddress).toBe(ONCHAIN);
    expect(m).toMatchObject({ usdcMint: null, liquidityB: null, feeBps: null, q: null });
  });
});
