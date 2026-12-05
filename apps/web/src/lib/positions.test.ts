import { Q64_ONE } from "@holyfake/client";
import { describe, expect, it } from "vitest";
import {
  type ChainMarket,
  positionGroup,
  positionStatus,
  positionValue,
  summarize,
} from "./positions";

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

describe("positionValue", () => {
  const prices = { miss: "0.2", hold: "0.3", fake: "0.5" };

  it("is tokens times the price while the market runs or waits for a result", () => {
    expect(positionValue({ kind: "open", closeTs: 1 }, "fake", 4n * T, prices)).toBe(20_000_000n);
    expect(positionValue({ kind: "closed" }, "hold", T, prices)).toBe(3_000_000n);
    expect(positionValue({ kind: "review" }, "miss", T, prices)).toBe(2_000_000n);
  });

  it("is the payout once it can be claimed, and nothing for a loser", () => {
    const claim = { kind: "claimable", amount: 7n, refund: true, finalize: false } as const;
    expect(positionValue(claim, "fake", T, prices)).toBe(7n);
    expect(positionValue({ kind: "lost" }, "fake", T, prices)).toBe(0n);
  });

  it("is unknown when the price cannot be read", () => {
    expect(positionValue({ kind: "closed" }, "hold", T, { ...prices, hold: "n/a" })).toBeNull();
  });
});

describe("summarize", () => {
  it("adds what can be claimed, the most the running markets can pay, and what lost", () => {
    const rows = [
      {
        marketId: "a",
        shares: T,
        status: { kind: "claimable", amount: T, refund: false, finalize: false },
        value: T,
        pnl: { amount: 4_000_000n, cost: 6_000_000n },
      },
      { marketId: "a", shares: T, status: { kind: "lost" }, value: 0n, pnl: null },
      {
        marketId: "b",
        shares: 3n * T,
        status: { kind: "open", closeTs: 1 },
        value: 1_500_000n,
        pnl: { amount: -500_000n, cost: 2_000_000n },
      },
      {
        marketId: "b",
        shares: T,
        status: { kind: "open", closeTs: 1 },
        value: 500_000n,
        pnl: null,
      },
      { marketId: "c", shares: T, status: { kind: "lost" }, value: 0n, pnl: null },
    ] as const;
    expect(summarize(rows)).toEqual({
      claimable: T,
      claimableCount: 1,
      // Only one outcome of market b can win, so it pays at most its largest holding.
      waiting: 3n * T,
      waitingCount: 1,
      waitingValue: 2_000_000n,
      lostCount: 2,
      // Only the two positions with a known cost count.
      pnl: { amount: 3_500_000n, count: 2 },
    });
    expect(positionGroup({ kind: "challenge", claimsOpenTs: 1, winning: true })).toBe("waiting");
  });
});
