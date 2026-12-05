import { describe, expect, it } from "vitest";
import {
  formatChange,
  formatClock,
  formatDuration,
  formatKLevel,
  formatPercent,
  formatPrice,
  formatTimeLeft,
  formatTokenPrice,
  formatUsdc,
  shortAddress,
} from "./format";

describe("formatTokenPrice", () => {
  it("keeps four significant digits for memecoin prices", () => {
    expect(formatTokenPrice("0.00000123")).toBe("$0.00000123");
    expect(formatTokenPrice("0.000012345678")).toBe("$0.00001235");
    expect(formatTokenPrice("0.0421")).toBe("$0.0421");
  });

  it("uses cents for prices of a dollar or more", () => {
    expect(formatTokenPrice("1.5")).toBe("$1.50");
    expect(formatTokenPrice("1234.5678")).toBe("$1,234.57");
  });

  it("shows zero plainly", () => {
    expect(formatTokenPrice("0")).toBe("$0.00");
  });
});

describe("formatUsdc", () => {
  it("shows a dollar sign and two decimals", () => {
    expect(formatUsdc("25")).toBe("$25.00");
    expect(formatUsdc(1234.567)).toBe("$1,234.57");
  });

  it("does not round a small non-zero amount to zero", () => {
    expect(formatUsdc("0.004")).toBe("<$0.01");
  });
});

describe("formatPrice", () => {
  it("shows an outcome price with a dollar sign and two decimals", () => {
    expect(formatPrice("0.42")).toBe("$0.42");
    expect(formatPrice("0.076")).toBe("$0.08");
    expect(formatPrice("0.5")).toBe("$0.50");
  });

  it("never shows $0.00 or $1.00 for a live price", () => {
    expect(formatPrice("0.002")).toBe("<$0.01");
    expect(formatPrice("0.998")).toBe(">$0.99");
  });

  it("shows the ends of a settled price plainly", () => {
    expect(formatPrice("0")).toBe("$0.00");
    expect(formatPrice("1")).toBe("$1.00");
  });
});
