import { describe, expect, it } from "vitest";
import {
  buildPoolRow,
  type PoolFilters,
  selectPools,
  summarize,
  type TrendingPoolInput,
} from "./candle-density-rows";

const NOW = 1_800_000_000 - (1_800_000_000 % 60);
const filters: PoolFilters = { minReserveUsd: 50_000, minVolumeH1Usd: 10_000, minPoolAgeSec: 7200 };

function pool(overrides: Partial<TrendingPoolInput["attributes"]> = {}): TrendingPoolInput {
  return {
    attributes: {
      address: "PoolAddr1",
      name: "BONK / SOL",
      reserve_in_usd: "120000.5",
      volume_usd: { h1: "25000" },
      pool_created_at: new Date((NOW - 86_400) * 1000).toISOString(),
      ...overrides,
    },
  };
}

describe("selectPools", () => {
  it("keeps a pool that passes every filter and parses the numbers", () => {
    expect(selectPools([pool()], filters, NOW)).toEqual([
      { address: "PoolAddr1", name: "BONK / SOL", reserveUsd: 120000.5, volumeH1Usd: 25000 },
    ]);
  });

  it("drops pools below the reserve floor", () => {
    expect(selectPools([pool({ reserve_in_usd: "49999" })], filters, NOW)).toEqual([]);
  });

  it("drops pools below the h1 volume floor or with no h1 volume", () => {
    expect(selectPools([pool({ volume_usd: { h1: "9999" } })], filters, NOW)).toEqual([]);
    expect(selectPools([pool({ volume_usd: {} })], filters, NOW)).toEqual([]);
  });

  it("drops pools younger than the minimum age and keeps one exactly that old", () => {
    const young = new Date((NOW - 7199) * 1000).toISOString();
    const exact = new Date((NOW - 7200) * 1000).toISOString();
    expect(selectPools([pool({ pool_created_at: young })], filters, NOW)).toEqual([]);
    expect(selectPools([pool({ pool_created_at: exact })], filters, NOW)).toHaveLength(1);
  });

  it("drops pools whose reserve or creation time is missing or unparsable", () => {
    expect(selectPools([pool({ reserve_in_usd: null })], filters, NOW)).toEqual([]);
    expect(selectPools([pool({ pool_created_at: "not a date" })], filters, NOW)).toEqual([]);
  });
});

describe("buildPoolRow", () => {
  const selected = {
    address: "PoolAddr1",
    name: "BONK / SOL",
    reserveUsd: 120000.5,
    volumeH1Usd: 25000,
  };
  const openTs = NOW - 240 * 60;
  const candle = (ts: number): number[] => [ts, 1, 2, 0.5, 1.5, 10];
  const allMinutes = Array.from({ length: 240 }, (_, i) => openTs + i * 60);

  it("reports a dense series as 240 candles and no gap", () => {
    const newestFirst = [...allMinutes].reverse().map(candle);
    expect(buildPoolRow(selected, newestFirst, openTs, NOW)).toEqual({
      ...selected,
      candlesFound: 240,
      candlesExpected: 240,
      longestGapMinutes: 0,
    });
  });

  it("measures the longest run of missing minutes", () => {
    const missing = new Set(allMinutes.slice(100, 120));
    const rows = allMinutes.filter((t) => !missing.has(t)).map(candle);
    const row = buildPoolRow(selected, rows, openTs, NOW);
    expect(row.candlesFound).toBe(220);
    expect(row.longestGapMinutes).toBe(20);
  });

  it("ignores candles outside the window and counts duplicates once", () => {
    const rows = [candle(NOW), candle(NOW - 3600), candle(NOW - 3600), candle(openTs - 60)];
    const row = buildPoolRow(selected, rows, openTs, NOW);
    expect(row.candlesFound).toBe(1);
  });

  it("treats an empty series as one gap covering the whole window", () => {
    const row = buildPoolRow(selected, [], openTs, NOW);
    expect(row.candlesFound).toBe(0);
    expect(row.longestGapMinutes).toBe(240);
  });
});

describe("summarize", () => {
  const row = (longestGapMinutes: number) => ({
    address: "a",
    name: "n",
    reserveUsd: 1,
    volumeH1Usd: 1,
    candlesFound: 1,
    candlesExpected: 240,
    longestGapMinutes,
  });

  it("counts pools whose gap reaches the review threshold, boundary included", () => {
    expect(summarize([row(9), row(10), row(45), row(0)], 10)).toEqual({
      poolsMeasured: 4,
      poolsWithReviewGap: 2,
      reviewGapMinutes: 10,
    });
  });
});
