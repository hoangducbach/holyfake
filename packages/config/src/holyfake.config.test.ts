import { describe, expect, it } from "vitest";
import { config, configSchema } from "./holyfake.config";

describe("config", () => {
  it("carries the thresholds the PRD sets", () => {
    expect(config.market.minReserveUsd).toBe(50_000);
    expect(config.market.kLevelsBps).toEqual([2500, 5000, 10000]);
    expect(config.market.durationsSec).toEqual([3600, 14400]);
    expect(config.settle.reviewGapMinutes).toBe(10);
  });

  it("rejects a K level that is not above the opening price", () => {
    const broken = { ...config, market: { ...config.market, kLevelsBps: [0] } };
    expect(() => configSchema.parse(broken)).toThrow();
  });
});
