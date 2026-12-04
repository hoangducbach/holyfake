import { describe, expect, it } from "vitest";
import { positionStatus, summarize } from "../lib/positions";
import { getMarket, listMarkets, listPositions } from "./mock";

const now = 1_800_000_000;

describe("mock data", () => {
  const markets = listMarkets(now);

  it("covers every market state", () => {
    const states = new Set(markets.map((m) => m.state));
    expect([...states].sort()).toEqual(
      ["finalized", "open", "proposed", "under_review", "voided"].sort(),
    );
  });

  it("has a final market for each outcome", () => {
    const outcomes = markets.flatMap((m) =>
      m.state === "finalized" ? [m.settlement.outcome] : [],
    );
    expect(new Set(outcomes)).toEqual(new Set(["miss", "hold", "fake"]));
  });

  it("has an open market that touched the target and one that did not", () => {
    const open = markets.filter((m) => m.state === "open");
    expect(open.some((m) => m.touchedAt !== null)).toBe(true);
    expect(open.some((m) => m.touchedAt === null)).toBe(true);
  });

  it("has a price older than 2 minutes", () => {
    expect(
      markets.some(
        (m) => m.state === "open" && m.priceUpdatedAt !== null && now - m.priceUpdatedAt > 120,
      ),
    ).toBe(true);
  });

  it("awaits a result with claims opening in the future", () => {
    const proposed = markets.find((m) => m.state === "proposed");
    expect(proposed?.state === "proposed" && proposed.settlement.claimsOpenTs > now).toBe(true);
  });

  it("has no market for +100% in 1 h, so the empty list can be seen", () => {
    expect(markets.filter((m) => m.kBps === 10000 && m.durationSec === 3600)).toEqual([]);
  });

  it("derives touch from candle closes", () => {
    const built = getMarket("bonk-25-1h", now);
    const k = Number(built?.market.k);
    const firstClose = built?.candles.find((c) => Number(c.c) >= k);
    expect(built?.market.touchedAt).toBe((firstClose?.t ?? 0) + 60);
  });
});

describe("positions", () => {
  const rows = listPositions(now).map(({ position, market }) => ({
    position,
    status: positionStatus(position, market),
  }));

  it("pays a won position 1 USDC per token", () => {
    const mew = rows.find((r) => r.position.marketId === "mew-50-4h");
    expect(mew?.status).toEqual({ kind: "claimable", amount: 200, refund: false });
  });

  it("refunds a voided market at its closing price", () => {
    const michi = rows.find((r) => r.position.marketId === "michi-50-1h");
    expect(michi?.status).toEqual({ kind: "claimable", amount: 31, refund: true });
  });

  it("marks a losing position as lost", () => {
    const pnut = rows.find((r) => r.position.marketId === "pnut-25-1h");
    expect(pnut?.status.kind).toBe("lost");
  });

  it("adds up what can be claimed", () => {
    expect(summarize(rows).claimable).toBe(200 + 90 + 31);
  });
});
