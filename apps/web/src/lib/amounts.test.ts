import { describe, expect, it } from "vitest";
import { formatMicro, formatSol, formatTokens, formatUsdcExact, toMicroAmount } from "./amounts";

describe("formatMicro", () => {
  it("keeps every micro digit that is not zero", () => {
    expect(formatMicro(9_999_876n)).toBe("9.999876");
    expect(formatMicro(1n)).toBe("0.000001");
  });

  it("shows at least two decimals", () => {
    expect(formatMicro(10_000_000n)).toBe("10.00");
    expect(formatMicro(10_500_000n)).toBe("10.50");
    expect(formatMicro(0n)).toBe("0.00");
  });

  it("groups thousands", () => {
    expect(formatMicro(1_234_567_890_000n)).toBe("1,234,567.89");
  });

  it("rounds down to the given number of decimals", () => {
    expect(formatMicro(9_999_876n, 2)).toBe("9.99");
    expect(formatMicro(29_574_112n, 2)).toBe("29.57");
  });
});

describe("formatUsdcExact and formatTokens", () => {
  it("names the unit for USDC and leaves tokens bare", () => {
    expect(formatUsdcExact(10_100_000n)).toBe("10.10 USDC");
    expect(formatTokens(29_574_112n)).toBe("29.574112");
  });
});

describe("formatSol", () => {
  it("shows lamports as SOL with up to three decimals", () => {
    expect(formatSol(512_345_678n)).toBe("0.512 SOL");
    expect(formatSol(2_000_000_000n)).toBe("2.00 SOL");
  });
});

describe("toMicroAmount", () => {
  it("turns a typed number into micro units, dropping digits past the sixth decimal", () => {
    expect(toMicroAmount(10)).toBe(10_000_000n);
    expect(toMicroAmount(0.1)).toBe(100_000n);
    expect(toMicroAmount(1.23456789)).toBe(1_234_567n);
  });

  it("answers 0 for an empty or negative field", () => {
    expect(toMicroAmount(undefined)).toBe(0n);
    expect(toMicroAmount(Number.NaN)).toBe(0n);
    expect(toMicroAmount(-1)).toBe(0n);
  });
});
