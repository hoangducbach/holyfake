import { describe, expect, it } from "vitest";
import { fromUsdc, hashBytes, toMicro, toUsd18 } from "./units";

describe("toUsd18", () => {
  it("scales a decimal string by 10^18 exactly, dropping digits beyond the 18th", () => {
    expect(toUsd18("1.5")).toBe(1_500_000_000_000_000_000n);
    expect(toUsd18("0.000012345")).toBe(12_345_000_000_000n);
    expect(toUsd18("42")).toBe(42_000_000_000_000_000_000n);
    expect(toUsd18("0.1234567890123456789")).toBe(123_456_789_012_345_678n);
  });

  it("reads exponent notation as decimal.js and String(number) write it", () => {
    expect(toUsd18("1.2e-7")).toBe(120_000_000_000n);
    expect(toUsd18("3E+2")).toBe(300_000_000_000_000_000_000n);
  });

  it("refuses negative and malformed input", () => {
    expect(() => toUsd18("-1")).toThrow(RangeError);
    expect(() => toUsd18("abc")).toThrow(RangeError);
    expect(() => toUsd18("")).toThrow(RangeError);
  });
});

describe("toMicro and fromUsdc", () => {
  it("converts whole USDC to micro-units and back to a decimal string", () => {
    expect(toMicro(100)).toBe(100_000_000n);
    expect(toMicro(0.5)).toBe(500_000n);
    expect(fromUsdc(1_234_567n)).toBe("1.234567");
    expect(fromUsdc(5n)).toBe("0.000005");
  });
});

describe("hashBytes", () => {
  it("turns a sha256 hex string into 32 bytes", () => {
    const bytes = hashBytes("ab".repeat(32));
    expect(bytes).toHaveLength(32);
    expect(bytes[0]).toBe(0xab);
  });

  it("refuses anything but 64 hex digits", () => {
    expect(() => hashBytes("ab")).toThrow(RangeError);
    expect(() => hashBytes("zz".repeat(32))).toThrow(RangeError);
  });
});
