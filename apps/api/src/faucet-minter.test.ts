import { describe, expect, it } from "vitest";
import { planFaucetGrant } from "./faucet-minter";

const SOL = 1_000_000_000n;
const rules = { solLamports: SOL / 50n, resolverMinLamports: SOL / 2n };

describe("planFaucetGrant", () => {
  it("adds 0.02 SOL for a wallet holding less than that", () => {
    expect(planFaucetGrant({ walletLamports: 0n, resolverLamports: 3n * SOL }, rules)).toEqual({
      ok: true,
      solLamports: SOL / 50n,
    });
    expect(
      planFaucetGrant({ walletLamports: SOL / 50n - 1n, resolverLamports: 3n * SOL }, rules),
    ).toEqual({ ok: true, solLamports: SOL / 50n });
  });

  it("sends no SOL to a wallet that already holds enough", () => {
    expect(
      planFaucetGrant({ walletLamports: SOL / 50n, resolverLamports: 3n * SOL }, rules),
    ).toEqual({
      ok: true,
      solLamports: 0n,
    });
  });

  it("refuses when the resolver wallet would fall under its floor", () => {
    expect(planFaucetGrant({ walletLamports: 0n, resolverLamports: SOL / 2n }, rules)).toEqual({
      ok: false,
    });
    expect(
      planFaucetGrant({ walletLamports: SOL, resolverLamports: SOL / 2n - 1n }, rules),
    ).toEqual({
      ok: false,
    });
  });
});
