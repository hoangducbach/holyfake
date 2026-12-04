import { address } from "@solana/kit";
import { describe, expect, it } from "vitest";
import {
  configAddress,
  feeVaultAddress,
  marketAddress,
  marketAddresses,
  outcomeMintAddress,
  vaultAddress,
} from "./pda";

// Values printed by programs/scripts/pda-vectors.sh, which derives them with the Solana CLI from
// the seeds in programs/programs/holyfake/src/state.rs (CONFIG_SEED, MARKET_SEED, ...).
const PROGRAM = address("2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW");
const TOKEN = address("So11111111111111111111111111111111111111112");
const KEY = { tokenMint: TOKEN, openTs: 1796400000, kBps: 2500, durationSec: 3600 };
const MARKET = "Cn21ugWevQtihRJZU3K6u9TRbW5JjQGgZiJTLU2tYeJk";

describe("PDAs", () => {
  it("derives the config and fee vault from constant seeds", async () => {
    expect(await configAddress(PROGRAM)).toBe("43Me7eVAuyJsPRjb2H5jEHzGKLfytgQd1tYWm1h4azkf");
    expect(await feeVaultAddress(PROGRAM)).toBe("CWs8aP9qyx8gvNH5eKLmaHjB3t5My6MptcEQXHYYBPzf");
  });

  it("derives the market from token mint, open_ts (i64 LE), k_bps (u16 LE), duration (u32 LE)", async () => {
    expect(await marketAddress(KEY, PROGRAM)).toBe(MARKET);
  });

  it("derives the vault and the three outcome mints from the market", async () => {
    const market = address(MARKET);
    expect(await vaultAddress(market, PROGRAM)).toBe(
      "9iEuP4ssRWvSCYSH1QMV6Fyt4bnTCTgBDpimkZmuYDDR",
    );
    expect(await outcomeMintAddress(market, 0, PROGRAM)).toBe(
      "DnPcR5WzRxRtK1ErRX5CVgNrCP43rFEqLq1hwoEsUSba",
    );
    expect(await outcomeMintAddress(market, 1, PROGRAM)).toBe(
      "CXYtnjhX2ayh9hYEiRvREogkb68P4Ez4uhhPsnF5pSMR",
    );
    expect(await outcomeMintAddress(market, 2, PROGRAM)).toBe(
      "2tJwgmGxCJWGtc23VP33DcWWEcRyPyvdVtgnpaPCYBk5",
    );
  });

  it("collects every address of a market in one call", async () => {
    const all = await marketAddresses(address(MARKET), PROGRAM);
    expect(all).toEqual({
      market: MARKET,
      vault: "9iEuP4ssRWvSCYSH1QMV6Fyt4bnTCTgBDpimkZmuYDDR",
      mints: [
        "DnPcR5WzRxRtK1ErRX5CVgNrCP43rFEqLq1hwoEsUSba",
        "CXYtnjhX2ayh9hYEiRvREogkb68P4Ez4uhhPsnF5pSMR",
        "2tJwgmGxCJWGtc23VP33DcWWEcRyPyvdVtgnpaPCYBk5",
      ],
    });
  });

  it("defaults to the program id in the IDL", async () => {
    expect(await configAddress()).toBe(await configAddress(PROGRAM));
  });
});
