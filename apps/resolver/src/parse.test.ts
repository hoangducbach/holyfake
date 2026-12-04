import { describe, expect, it } from "vitest";
import { parsePool, parseTokenInfo } from "./parse";

const rawPool = {
  attributes: {
    address: "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
    reserve_in_usd: "149884.3321",
    volume_usd: { h1: "46673.10", h24: "1" },
    pool_created_at: "2026-10-09T04:48:08Z",
  },
  relationships: {
    base_token: { data: { id: "solana_8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ" } },
    quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } },
    dex: { data: { id: "pumpswap" } },
  },
};

describe("parsePool", () => {
  it("strips the network prefix from token ids and reads the facts the filters need", () => {
    expect(parsePool(rawPool)).toEqual({
      address: "cb4GFRgEitfu5qtxfRMiqzsaVPwgbD3HEor4cs2jFpn",
      baseToken: "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ",
      quoteToken: "So11111111111111111111111111111111111111112",
      dex: "pumpswap",
      reserveUsd: "149884.3321",
      volumeH1Usd: "46673.10",
      createdAtSec: Date.parse("2026-10-09T04:48:08Z") / 1000,
    });
  });

  it("turns missing or null numbers into null, never into 0", () => {
    const parsed = parsePool({
      ...rawPool,
      attributes: {
        ...rawPool.attributes,
        reserve_in_usd: null,
        volume_usd: {},
        pool_created_at: "",
      },
    });
    expect(parsed).toMatchObject({ reserveUsd: null, volumeH1Usd: null, createdAtSec: null });
  });

  it("returns null for a pool with no base or quote token relationship", () => {
    expect(parsePool({ ...rawPool, relationships: {} })).toBeNull();
  });
});

describe("parseTokenInfo", () => {
  it("keeps the raw safety fields and the display fields", () => {
    const info = parseTokenInfo({
      attributes: {
        symbol: "QI",
        name: "Quantum Inu",
        image_url: "https://img/qi.png",
        mint_authority: "no",
        freeze_authority: "no",
        is_honeypot: "unknown",
        launchpad_details: { completed: true, graduation_percentage: 100 },
      },
    });
    expect(info).toEqual({
      symbol: "QI",
      name: "Quantum Inu",
      imageUrl: "https://img/qi.png",
      safety: {
        mint_authority: "no",
        freeze_authority: "no",
        is_honeypot: "unknown",
        launchpad_details: { completed: true, graduation_percentage: 100 },
      },
    });
  });

  it("leaves absent safety fields undefined so the filter can fail them", () => {
    const info = parseTokenInfo({ attributes: { symbol: "X", name: "X", image_url: null } });
    expect(info.imageUrl).toBeNull();
    expect(info.safety.mint_authority).toBeUndefined();
    expect(info.safety.is_honeypot).toBeUndefined();
    expect(info.safety.launchpad_details).toBeUndefined();
  });
});
