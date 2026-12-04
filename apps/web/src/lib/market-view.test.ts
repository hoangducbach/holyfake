import { describe, expect, it } from "vitest";
import type { ApiMarket } from "./api-schema";
import { toMarket } from "./market-view";

const base: ApiMarket = {
  id: "6b22d792-2b9b-4cb0-8ba2-aa2534615c62",
  token: {
    address: "9xtn8md2dUVnbweTHaVGAD2TyNUayHDKHugv6H9npump",
    symbol: "QI",
    name: "Quantum Intelligence",
    imageUrl: "https://assets.geckoterminal.com/x",
  },
  referencePool: "BW6QDjTJVoAZ54niFH7Wr7fcKBWcx6VHpmESXJ8FguUp",
  p0: "0.001757",
  k: "0.002196",
  kBps: 2500,
  durationSec: 3600,
  openTs: 1_000,
  closeTs: 4_600,
  timeLeftSec: 3000,
  state: "open",
  touchedAt: null,
  lastPrice: "0.0016",
  priceUpdatedAt: 1_500,
  outcomePrices: { miss: "0.3333", hold: "0.3333", fake: "0.3334" },
  dumpChance: "0.5",
  attribution: { text: "Data by CoinGecko API", url: "https://www.coingecko.com/en/api" },
};

describe("toMarket", () => {
  it("renames the pool and keeps the token", () => {
    const m = toMarket(base);
    expect(m.poolAddress).toBe(base.referencePool);
    expect(m.token).toEqual({ ...base.token, symbol: "QI", name: "Quantum Intelligence" });
    expect(m.prices).toEqual(base.outcomePrices);
  });

  it("works out the dump chance as Fake price over Pumped price", () => {
    const m = toMarket({ ...base, outcomePrices: { miss: "0.5", hold: "0.1", fake: "0.4" } });
    expect(Number(m.dumpChance)).toBeCloseTo(0.8, 10);
  });

  it("ignores the API's own dump chance", () => {
    const m = toMarket({ ...base, dumpChance: "0.99" });
    expect(Number(m.dumpChance)).toBeCloseTo(0.3334 / 0.6667, 10);
  });

  it("has no dump chance when Real pump and Fake pump are both zero", () => {
    const m = toMarket({ ...base, outcomePrices: { miss: "1", hold: "0", fake: "0" } });
    expect(m.dumpChance).toBeNull();
  });

  it("falls back to the name, then the address, when the symbol is missing", () => {
    expect(toMarket({ ...base, token: { ...base.token, symbol: null } }).token.symbol).toBe(
      "Quantum Intelligence",
    );
    const bare = toMarket({ ...base, token: { ...base.token, symbol: null, name: null } });
    expect(bare.token.symbol).toBe("9xtn…pump");
    expect(bare.token.name).toBe("");
  });

  it("keeps a missing price as null", () => {
    const m = toMarket({ ...base, lastPrice: null, priceUpdatedAt: null });
    expect(m.lastPrice).toBeNull();
    expect(m.priceUpdatedAt).toBeNull();
  });

  it("maps a closed market without a result to closed", () => {
    expect(toMarket({ ...base, state: "closed" }).state).toBe("closed");
  });

  it("builds a settlement for a proposed market", () => {
    const m = toMarket({
      ...base,
      state: "proposed",
      outcome: "FAKE",
      settlePrice: "0.0019",
      proposedAt: 4_700,
      claimableAt: 5_000,
      proofSha256: "ab".repeat(32),
      proofUrl: "http://localhost:4000/proofs/x.json",
    });
    expect(m).toMatchObject({
      state: "proposed",
      settlement: {
        outcome: "fake",
        settlePrice: "0.0019",
        proposedAt: 4_700,
        claimsOpenTs: 5_000,
        proof: { proofUrl: "http://localhost:4000/proofs/x.json", proofHash: "ab".repeat(32) },
      },
    });
  });

  it("falls back to closed while the API has not sent the result yet", () => {
    expect(toMarket({ ...base, state: "finalized" }).state).toBe("closed");
    expect(toMarket({ ...base, state: "proposed", outcome: "bogus" }).state).toBe("closed");
  });

  it("has no proof when neither the file nor the hash is there", () => {
    const m = toMarket({
      ...base,
      state: "finalized",
      outcome: "hold",
      settlePrice: "1",
      proposedAt: 1,
      claimableAt: 2,
    });
    expect(m.state === "finalized" && m.settlement.proof).toBeNull();
  });

  it("reads the review reason", () => {
    const reason = (r: string | null) => {
      const m = toMarket({ ...base, state: "under_review", reviewReason: r });
      return m.state === "under_review" ? m.reason : null;
    };
    expect(reason("gap")).toBe("gap");
    expect(reason("few_candles")).toBe("few_candles");
    expect(reason(null)).toBe("other");
    expect(reason("something else")).toBe("other");
  });

  it("keeps the on-chain addresses only when all of them are there", () => {
    const onChain = {
      onchainAddress: "3XLuTEmJPgqrZX7Hojv7BcnnyFK1gjHsBzrPryhKRLP4",
      programId: "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW",
      usdcMint: "8FEpqJo6sBLrdkW8JGd7N4KzMARLjMBYeeuRYTDvqPa8",
      mints: { miss: "m", hold: "h", fake: "f" },
    };
    expect(toMarket({ ...base, ...onChain }).chain).toEqual({
      address: onChain.onchainAddress,
      programId: onChain.programId,
      usdcMint: onChain.usdcMint,
      mints: onChain.mints,
    });
    expect(toMarket(base).chain).toBeNull();
    expect(toMarket({ ...base, ...onChain, usdcMint: null }).chain).toBeNull();
  });

  it("refunds a voided market at the prices it closed on", () => {
    const m = toMarket({ ...base, state: "voided" });
    expect(m.state === "voided" && m.closingPrices).toEqual(base.outcomePrices);
  });
});
