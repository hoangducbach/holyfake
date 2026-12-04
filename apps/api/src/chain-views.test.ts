import { marketAddresses } from "@holyfake/client";
import type { Address } from "@solana/kit";
import { describe, expect, it, vi } from "vitest";
import type { ChainReader } from "./chain-reader";
import { buildChainViews } from "./chain-views";
import type { MarketRow } from "./markets";

const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW" as Address;
const A = "HMfkKqkN6FQidmCQEWsgZwsL3bfbumdnoc1WG6G2Xqve";
const B = "Cn21ugWevQtihRJZU3K6u9TRbW5JjQGgZiJTLU2tYeJk";
const row = (id: string, onchainAddress: string | null) => ({ id, onchainAddress }) as MarketRow;
const config = { feeBps: 100 } as never;

describe("buildChainViews", () => {
  it("reads all on-chain addresses in one call and pairs each row with its account and mints", async () => {
    const accountA = { b: 1n } as never;
    const read = vi.fn(async (_addresses: readonly string[]) => ({
      config,
      markets: new Map([[A, accountA]]),
    }));
    const reader: ChainReader = { programId: PROGRAM, read };
    const views = await buildChainViews(reader, [row("r1", A), row("r2", B), row("r3", null)]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith([A, B]);
    expect(views.get("r1")?.account).toBe(accountA);
    expect(views.get("r1")?.mints.hold).toBe(
      (await marketAddresses(A as Address, PROGRAM)).mints[1],
    );
    expect(views.get("r2")?.account).toBeNull();
    expect(views.has("r3")).toBe(false);
  });

  it("keeps the mints when the chain read fails", async () => {
    const reader: ChainReader = { programId: PROGRAM, read: async () => null };
    const views = await buildChainViews(reader, [row("r1", A)]);
    expect(views.get("r1")).toMatchObject({ account: null, config: null, onchainAddress: A });
  });

  it("answers an empty map when chain reads are off, and skips an address that is not base58", async () => {
    expect((await buildChainViews(undefined, [row("r1", A)])).size).toBe(0);
    const read = vi.fn(async () => null);
    const views = await buildChainViews({ programId: PROGRAM, read }, [
      row("r1", "not an address"),
    ]);
    expect(views.size).toBe(0);
  });
});
