import { generated } from "@holyfake/client";
import type { Address, ReadonlyUint8Array } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { toTrade, tradedEventsFromLogs } from "./trade-events";

const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW";
const OTHER = "ComputeBudget111111111111111111111111111111";
const MARKET = "5RaKWYebrTE6AKawMYU7TiCbrDm6gfMheU3wgpUw1REu" as Address;
const USER = "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ" as Address;

const base64 = (bytes: ReadonlyUint8Array) => Buffer.from(bytes).toString("base64");

function traded(
  kind: generated.TradeKindArgs,
  amount = 2_500_000n,
  usdc = 1_234_567n,
  fee = 12_345n,
) {
  const bytes = generated
    .getTradedEventEncoder()
    .encode({ market: MARKET, user: USER, kind, amount, usdc, fee, q: [1n, -2n, 3n] });
  return `Program data: ${base64(bytes)}`;
}

/** The log lines of one top-level call of the program, as the validator prints them. */
const call = (...inner: string[]) => [
  `Program ${PROGRAM} invoke [1]`,
  "Program log: Instruction: Buy",
  ...inner,
  `Program ${PROGRAM} consumed 41000 of 200000 compute units`,
  `Program ${PROGRAM} success`,
];

describe("tradedEventsFromLogs", () => {
  it("reads all four kinds, numbering them in log order", () => {
    const logs = [
      `Program ${OTHER} invoke [1]`,
      `Program ${OTHER} success`,
      ...call(traded({ __kind: "Buy", outcome: 0 }), traded({ __kind: "Sell", outcome: 2 })),
      ...call(traded({ __kind: "MintSet" }), traded({ __kind: "MergeSet" })),
    ];
    const events = tradedEventsFromLogs(logs, PROGRAM);
    expect(events.map((e) => [e.index, e.kind, e.outcome])).toEqual([
      [0, "buy", "MISS"],
      [1, "sell", "FAKE"],
      [2, "mint_set", null],
      [3, "merge_set", null],
    ]);
    expect(events[0]).toEqual({
      index: 0,
      market: MARKET,
      wallet: USER,
      kind: "buy",
      outcome: "MISS",
      tokensMicro: 2_500_000n,
      usdcMicro: 1_234_567n,
      feeMicro: 12_345n,
    });
    expect(
      tradedEventsFromLogs(call(traded({ __kind: "Buy", outcome: 1 })), PROGRAM)[0]?.outcome,
    ).toBe("HOLD");
  });

  it("ignores other events, other programs' data, bad base64 and plain logs", () => {
    const created = generated.getMarketCreatedEventEncoder().encode({
      market: MARKET,
      tokenMint: USER,
      openTs: 1n,
      closeTs: 2n,
      kBps: 2500,
      durationSec: 3600,
      b: 1n,
      subsidy: 1n,
    });
    const logs = [
      // Another program logging the very bytes of a Traded event is not a trade.
      `Program ${OTHER} invoke [1]`,
      traded({ __kind: "Buy", outcome: 0 }),
      `Program ${OTHER} success`,
      ...call(
        `Program data: ${base64(created)}`,
        "Program data: not base64 at all!",
        "Program data: AAAA",
        "Program log: Traded",
      ),
      // A CPI from the program into another: data written inside belongs to the callee.
      `Program ${PROGRAM} invoke [1]`,
      `Program ${OTHER} invoke [2]`,
      traded({ __kind: "MintSet" }),
      `Program ${OTHER} failed: custom program error: 0x1`,
      traded({ __kind: "MergeSet" }),
      `Program ${PROGRAM} success`,
    ];
    const events = tradedEventsFromLogs(logs, PROGRAM);
    expect(events.map((e) => [e.index, e.kind])).toEqual([[0, "merge_set"]]);
    expect(tradedEventsFromLogs([], PROGRAM)).toEqual([]);
  });
});

describe("toTrade", () => {
  it("turns micro units into exact decimal strings", () => {
    const trade = toTrade({
      signature: "sig",
      index: 1,
      ts: 1_800_000_000,
      wallet: USER,
      kind: "sell",
      outcome: "HOLD",
      tokensMicro: 1n,
      usdcMicro: "18446744073709551615",
      feeMicro: 0n,
    });
    expect(trade).toEqual({
      signature: "sig",
      index: 1,
      ts: 1_800_000_000,
      wallet: USER,
      kind: "sell",
      outcome: "HOLD",
      tokens: "0.000001",
      usdc: "18446744073709.551615",
      fee: "0.000000",
    });
    expect(toTrade({ ...trade, tokensMicro: "1234567", usdcMicro: 0n, feeMicro: 10n }).tokens).toBe(
      "1.234567",
    );
  });
});
