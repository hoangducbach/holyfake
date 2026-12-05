import type { Trade } from "@holyfake/core";
import { describe, expect, it } from "vitest";
import {
  costBasis,
  formatPnlPercent,
  formatSignedUsdc,
  parseMicro,
  positionPnl,
  valueAtPrice,
} from "./pnl";

const ME = "me";
let n = 0;
function trade(t: Partial<Trade> & Pick<Trade, "kind" | "tokens" | "usdc">): Trade {
  n += 1;
  return {
    signature: `sig${n}`,
    index: 0,
    ts: n,
    wallet: ME,
    outcome: null,
    fee: "0",
    ...t,
  };
}

describe("parseMicro", () => {
  it("reads plain decimals exactly", () => {
    expect(parseMicro("12")).toBe(12_000_000n);
    expect(parseMicro("12.5")).toBe(12_500_000n);
    expect(parseMicro("0.000001")).toBe(1n);
    expect(parseMicro("1.2500000")).toBe(1_250_000n);
  });

  it("refuses what is not a decimal or has hidden precision", () => {
    expect(parseMicro("")).toBeNull();
    expect(parseMicro("-1")).toBeNull();
    expect(parseMicro("1e3")).toBeNull();
    expect(parseMicro("abc")).toBeNull();
    expect(parseMicro("0.0000001")).toBeNull();
  });
});

describe("costBasis", () => {
  it("adds the fee to a buy", () => {
    const basis = costBasis(
      [trade({ kind: "buy", outcome: "FAKE", tokens: "10", usdc: "4", fee: "0.04" })],
      ME,
    );
    expect(basis?.fake).toEqual({ cost: 4_040_000n, tokens: 10_000_000n });
    expect(basis?.hold).toEqual({ cost: 0n, tokens: 0n });
  });

  it("takes what a sale paid out, after its fee, off the cost and the tokens", () => {
    const basis = costBasis(
      [
        trade({ kind: "buy", outcome: "HOLD", tokens: "10", usdc: "4", fee: "0.04" }),
        trade({ kind: "sell", outcome: "HOLD", tokens: "4", usdc: "2", fee: "0.02" }),
      ],
      ME,
    );
    expect(basis?.hold).toEqual({ cost: 2_060_000n, tokens: 6_000_000n });
  });

  it("splits a minted set evenly, odd micro-units to the first outcomes, to the exact total", () => {
    const basis = costBasis([trade({ kind: "mint_set", tokens: "3", usdc: "3", fee: "0.01" })], ME);
    expect(basis?.miss.cost).toBe(1_003_334n);
    expect(basis?.hold.cost).toBe(1_003_333n);
    expect(basis?.fake.cost).toBe(1_003_333n);
    const total = (basis?.miss.cost ?? 0n) + (basis?.hold.cost ?? 0n) + (basis?.fake.cost ?? 0n);
    expect(total).toBe(3_010_000n);
    expect(basis?.fake.tokens).toBe(3_000_000n);
  });

  it("takes a returned set off every outcome", () => {
    const basis = costBasis(
      [
        trade({ kind: "mint_set", tokens: "3", usdc: "3" }),
        trade({ kind: "merge_set", tokens: "1", usdc: "1", fee: "0.01" }),
      ],
      ME,
    );
    expect(basis?.miss).toEqual({ cost: 1_000_000n - 330_000n, tokens: 2_000_000n });
    expect(basis?.fake).toEqual({ cost: 1_000_000n - 330_000n, tokens: 2_000_000n });
  });

  it("ignores other wallets", () => {
    const basis = costBasis(
      [trade({ kind: "buy", outcome: "FAKE", tokens: "5", usdc: "2", wallet: "other" })],
      ME,
    );
    expect(basis?.fake).toEqual({ cost: 0n, tokens: 0n });
  });

  it("gives up on a trade of the wallet it cannot read, but not on someone else's", () => {
    expect(costBasis([trade({ kind: "buy", outcome: "FAKE", tokens: "x", usdc: "1" })], ME)).toBe(
      null,
    );
    expect(costBasis([trade({ kind: "buy", outcome: null, tokens: "1", usdc: "1" })], ME)).toBe(
      null,
    );
    expect(
      costBasis([trade({ kind: "buy", outcome: "FAKE", tokens: "x", usdc: "1", wallet: "o" })], ME),
    ).not.toBeNull();
  });
});

describe("positionPnl", () => {
  const basis = costBasis(
    [trade({ kind: "buy", outcome: "FAKE", tokens: "10", usdc: "4", fee: "0.04" })],
    ME,
  );

  it("is the value minus the net cost when the trades add up to the tokens held", () => {
    expect(positionPnl(basis, "fake", 10_000_000n, 6_000_000n)).toEqual({
      amount: 1_960_000n,
      cost: 4_040_000n,
    });
    expect(positionPnl(basis, "fake", 10_000_000n, 0n)?.amount).toBe(-4_040_000n);
  });

  it("is unknown when the history does not add up to what is held", () => {
    expect(positionPnl(basis, "fake", 12_000_000n, 6_000_000n)).toBeNull();
    expect(positionPnl(basis, "hold", 10_000_000n, 6_000_000n)).toBeNull();
    expect(positionPnl(null, "fake", 1n, 1n)).toBeNull();
  });
});

describe("formatting", () => {
  it("signs money with a plus or a minus sign and a $", () => {
    expect(formatSignedUsdc(1_960_000n)).toBe("+$1.96");
    expect(formatSignedUsdc(-400_000n)).toBe("−$0.40");
    expect(formatSignedUsdc(0n)).toBe("$0.00");
  });

  it("gives the percentage of the cost, to one decimal, toward zero", () => {
    expect(formatPnlPercent({ amount: 500_000n, cost: 4_000_000n })).toBe("+12.5%");
    expect(formatPnlPercent({ amount: -1_000_000n, cost: 3_000_000n })).toBe("−33.3%");
    expect(formatPnlPercent({ amount: 1n, cost: 4_000_000n })).toBe("0.0%");
    expect(formatPnlPercent({ amount: 5n, cost: 0n })).toBeNull();
  });
});

describe("valueAtPrice", () => {
  it("multiplies exactly and rounds down", () => {
    expect(valueAtPrice(4_000_000n, "0.25")).toBe(1_000_000n);
    expect(valueAtPrice(3n, "0.5")).toBe(1n);
    expect(valueAtPrice(1_000_000n, "0.4237")).toBe(423_700n);
    expect(valueAtPrice(1n, "abc")).toBeNull();
  });
});
