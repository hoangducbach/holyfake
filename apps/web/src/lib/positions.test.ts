import { Q64_ONE } from "@holyfake/client";
import { describe, expect, it } from "vitest";
import { type ChainMarket, positionGroup, positionStatus, summarize } from "./positions";

const base = { closeTs: 1_000, pClose: [0n, 0n, 0n] as const };
const T = 10_000_000n;

describe("positionStatus", () => {
  it("is open while trading runs, and closed after the deadline until there is a result", () => {
    const m: ChainMarket = { ...base, state: { kind: "open" } };
    expect(positionStatus(m, "fake", T, 999)).toEqual({ kind: "open", closeTs: 1_000 });
    expect(positionStatus(m, "fake", T, 1_000)).toEqual({ kind: "closed" });
  });

  it("waits for the challenge period with the time claims open (AC10)", () => {
    const m: ChainMarket = {
      ...base,
      state: { kind: "proposed", outcome: 2, challengeEndsAt: 1_300 },
    };
    expect(positionStatus(m, "fake", T, 1_200)).toEqual({
      kind: "challenge",
      claimsOpenTs: 1_300,
      winning: true,
    });
    expect(positionStatus(m, "hold", T, 1_200)).toEqual({
      kind: "challenge",
      claimsOpenTs: 1_300,
      winning: false,
    });
  });

  it("lets a winner claim once the challenge period is over, finalizing in the same transaction", () => {
    const m: ChainMarket = {
      ...base,
      state: { kind: "proposed", outcome: 2, challengeEndsAt: 1_300 },
    };
    expect(positionStatus(m, "fake", T, 1_300)).toEqual({
      kind: "claimable",
      amount: T,
      refund: false,
      finalize: true,
    });
    expect(positionStatus(m, "miss", T, 1_300)).toEqual({ kind: "lost" });
  });

  it("pays 1 USDC per winning token on a final market and nothing for a losing one (AC9)", () => {
    const m: ChainMarket = { ...base, state: { kind: "finalized", outcome: 1 } };
    expect(positionStatus(m, "hold", T, 5_000)).toEqual({
      kind: "claimable",
      amount: T,
      refund: false,
      finalize: false,
    });
    expect(positionStatus(m, "fake", T, 5_000)).toEqual({ kind: "lost" });
  });

  it("pauses claims under review", () => {
    expect(positionStatus({ ...base, state: { kind: "underReview" } }, "miss", T, 5_000)).toEqual({
      kind: "review",
    });
  });

  it("refunds a voided market at the closing price, rounded down as the program pays", () => {
    const m: ChainMarket = {
      ...base,
      state: { kind: "voided" },
      pClose: [Q64_ONE / 2n, Q64_ONE / 4n, Q64_ONE / 4n],
    };
    expect(positionStatus(m, "miss", T, 5_000)).toEqual({
      kind: "claimable",
      amount: 5_000_000n,
      refund: true,
      finalize: false,
    });
    expect(positionStatus(m, "miss", 1n, 5_000)).toEqual({ kind: "lost" });
  });
});

describe("summarize", () => {
  it("adds what can be claimed, the most the running markets can pay, and what lost", () => {
    const rows = [
      {
        marketId: "a",
        shares: T,
        status: { kind: "claimable", amount: T, refund: false, finalize: false },
      },
      { marketId: "a", shares: T, status: { kind: "lost" } },
      { marketId: "b", shares: 3n * T, status: { kind: "open", closeTs: 1 } },
      { marketId: "b", shares: T, status: { kind: "open", closeTs: 1 } },
      { marketId: "c", shares: T, status: { kind: "lost" } },
    ] as const;
    expect(summarize(rows)).toEqual({
      claimable: T,
      claimableCount: 1,
      // Only one outcome of market b can win, so it pays at most its largest holding.
      waiting: 3n * T,
      waitingCount: 1,
      lostCount: 2,
    });
    expect(positionGroup({ kind: "challenge", claimsOpenTs: 1, winning: true })).toBe("waiting");
  });
});
