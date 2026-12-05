import { describe, expect, it } from "vitest";
import { config, configSchema } from "./holyfake.config";

describe("config", () => {
  it("carries the thresholds the PRD sets", () => {
    expect(config.market.minReserveUsd).toBe(50_000);
    expect(config.market.kLevelsBps).toEqual([2500, 5000, 10000]);
    expect(config.market.durationsSec).toEqual([3600, 14400]);
    expect(config.settle.reviewGapMinutes).toBe(10);
  });

  it("opens at most 12 markets, +50% over 4 h first", () => {
    expect(config.market.maxOpenMarkets).toBe(12);
    expect(config.market.openPriority[0]).toEqual({ kBps: 5000, durationSec: 14400 });
  });

  it("rejects a priority pair outside the K levels and durations", () => {
    const broken = {
      ...config,
      market: { ...config.market, openPriority: [{ kBps: 7777, durationSec: 3600 }] },
    };
    expect(() => configSchema.parse(broken)).toThrow(/openPriority/);
  });

  it("polls prices every 15 s, no faster than the 10 s cache of the multi-pool endpoint", () => {
    expect(config.polling.priceSeconds).toBe(15);
  });

  it("caps live streaming at 3,000 credits a day, 4 pools and 200 streams", () => {
    expect(config.live).toMatchObject({
      graceSeconds: 30,
      creditsPerDay: 3000,
      creditsPerMessage: 0.1,
      maxPools: 4,
      maxStreamsPerIp: 4,
      maxStreams: 200,
    });
  });

  it("rejects a K level that is not above the opening price", () => {
    const broken = { ...config, market: { ...config.market, kLevelsBps: [0] } };
    expect(() => configSchema.parse(broken)).toThrow();
  });
});
