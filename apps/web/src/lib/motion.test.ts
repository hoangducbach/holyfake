import { describe, expect, it } from "vitest";
import { duration, staggerDelay, valueChange } from "./motion";

describe("valueChange", () => {
  it("is none when the shown text is the same, even if the number moved", () => {
    expect(valueChange({ text: "0.12", value: 0.1201 }, { text: "0.12", value: 0.1204 })).toBe(
      "none",
    );
  });

  it("says up or down from the numbers", () => {
    expect(valueChange({ text: "0.12", value: 0.12 }, { text: "0.13", value: 0.13 })).toBe("up");
    expect(valueChange({ text: "0.13", value: 0.13 }, { text: "0.12", value: 0.12 })).toBe("down");
  });

  it("is changed, without a direction, when a side has no number", () => {
    expect(valueChange({ text: "No price yet", value: null }, { text: "$0.01", value: 0.01 })).toBe(
      "changed",
    );
    expect(valueChange({ text: "a" }, { text: "b" })).toBe("changed");
    expect(valueChange({ text: "x", value: Number.NaN }, { text: "y", value: 1 })).toBe("changed");
  });

  it("is changed when the text differs but the numbers are equal", () => {
    expect(valueChange({ text: "1 token", value: 1 }, { text: "1 tokens", value: 1 })).toBe(
      "changed",
    );
  });
});

describe("staggerDelay", () => {
  it("starts at zero and grows per item", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(1)).toBeGreaterThan(0);
    expect(staggerDelay(2)).toBeCloseTo(staggerDelay(1) * 2);
  });

  it("is capped, so a long list shows quickly", () => {
    expect(staggerDelay(200)).toBe(staggerDelay(8));
    expect(staggerDelay(200)).toBeLessThanOrEqual(duration.slow + 0.001);
  });

  it("treats a negative index as the first item", () => {
    expect(staggerDelay(-3)).toBe(0);
  });
});
