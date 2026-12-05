import { describe, expect, it } from "vitest";
import {
  formatChange,
  formatClock,
  formatDuration,
  formatKLevel,
  formatPercent,
  formatPrice,
  formatTimeLeft,
  formatTokenCount,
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

describe("formatTokenCount", () => {
  it("shows two decimals and groups thousands", () => {
    expect(formatTokenCount("12.5")).toBe("12.50");
    expect(formatTokenCount("1234.567")).toBe("1,234.57");
  });

  it("does not round a small non-zero amount to zero", () => {
    expect(formatTokenCount("0.001")).toBe("<0.01");
  });
});

describe("formatPercent", () => {
  it("rounds to a whole percent", () => {
    expect(formatPercent("0.734")).toBe("73%");
    expect(formatPercent(0.5)).toBe("50%");
  });

  it("keeps the extremes honest", () => {
    expect(formatPercent("0.003")).toBe("<1%");
    expect(formatPercent("0.997")).toBe(">99%");
    expect(formatPercent("0")).toBe("0%");
    expect(formatPercent("1")).toBe("100%");
  });
});

describe("formatChange", () => {
  it("signs the change", () => {
    expect(formatChange(0.021)).toBe("+2.1%");
    expect(formatChange(-0.15)).toBe("−15.0%");
    expect(formatChange(0)).toBe("0.0%");
  });
});

describe("formatKLevel", () => {
  it("turns basis points into a target", () => {
    expect(formatKLevel(2500)).toBe("+25%");
    expect(formatKLevel(10000)).toBe("+100%");
  });
});

// A number never wraps away from its unit.
const nb = (s: string) => s.replace(/(\d) /g, "$1 ");

describe("formatDuration", () => {
  it("uses hours and minutes", () => {
    expect(formatDuration(3600)).toBe(nb("1 h"));
    expect(formatDuration(14400)).toBe(nb("4 h"));
    expect(formatDuration(1800)).toBe(nb("30 min"));
    expect(formatDuration(5400)).toBe(nb("1 h 30 min"));
  });
});

describe("formatTimeLeft", () => {
  it("drops seconds when an hour or more is left", () => {
    expect(formatTimeLeft(3 * 3600 + 12 * 60 + 40)).toBe(nb("3 h 12 min"));
  });

  it("shows minutes and seconds under an hour", () => {
    expect(formatTimeLeft(12 * 60 + 5)).toBe(nb("12 min 5 s"));
    expect(formatTimeLeft(45)).toBe(nb("45 s"));
  });

  it("never goes negative", () => {
    expect(formatTimeLeft(-30)).toBe(nb("0 s"));
  });
});

describe("formatClock", () => {
  it("shows a 24-hour clock in the given time zone", () => {
    const ts = Date.UTC(2026, 11, 4, 14, 5) / 1000;
    expect(formatClock(ts, "UTC")).toBe("14:05");
    expect(formatClock(ts, "Asia/Ho_Chi_Minh")).toBe("21:05");
  });
});

describe("shortAddress", () => {
  it("keeps four characters at each end", () => {
    expect(shortAddress("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU")).toBe("7xKX…gAsU");
  });

  it("leaves short strings alone", () => {
    expect(shortAddress("abc")).toBe("abc");
  });
});
