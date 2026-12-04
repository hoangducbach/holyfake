import { describe, expect, it } from "vitest";
import { isStale } from "./market";

describe("isStale", () => {
  it("is fresh up to 2 minutes and stale after", () => {
    expect(isStale(1_000, 1_120)).toBe(false);
    expect(isStale(1_000, 1_121)).toBe(true);
  });

  it("is not stale before the first price, so there is no time to show", () => {
    expect(isStale(null, 9_999)).toBe(false);
  });
});
