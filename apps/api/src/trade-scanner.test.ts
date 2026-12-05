import { generated } from "@holyfake/client";
import type { Trade } from "@holyfake/core";
import type { Address } from "@solana/kit";
import { describe, expect, it } from "vitest";
import type { NewTrade, TradeStore } from "./pg-trades";
import { toTrade } from "./trade-events";
import { createTradeScanner, type TradeRpc } from "./trade-scanner";

const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW" as Address;
const MARKET = "5RaKWYebrTE6AKawMYU7TiCbrDm6gfMheU3wgpUw1REu";
const OTHER_MARKET = "7u6iuZcxsPYtBqdRCZ2LEYavTKgASV3K9iJ12njrmp4V";
const USER = "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ" as Address;

const buyLogs = (...markets: string[]) => [
  `Program ${PROGRAM} invoke [1]`,
  ...markets.map(
    (market) =>
      `Program data: ${Buffer.from(
        generated.getTradedEventEncoder().encode({
          market: market as Address,
          user: USER,
          kind: { __kind: "Buy", outcome: 1 },
          amount: 1_000_000n,
          usdc: 500_000n,
          fee: 5_000n,
          q: [0n, 0n, 0n],
        }),
      ).toString("base64")}`,
  ),
  `Program ${PROGRAM} success`,
];

type Tx = { slot: bigint; blockTime: bigint; meta: { err: unknown; logMessages: string[] } } | null;

/** A fake chain: signatures newest first, transactions by signature, `fail` throws on read. */
function chain(sigs: { signature: string; err?: unknown }[], txs: Record<string, Tx | "fail">) {
  const calls: { method: string; arg: unknown }[] = [];
  const rpc = {
    getSignaturesForAddress: (addr: string, opts: unknown) => ({
      send: async () => {
        calls.push({ method: "sigs", arg: { addr, opts } });
        return sigs.map((s) => ({ signature: s.signature, err: s.err ?? null, blockTime: 1n }));
      },
    }),
    getTransaction: (signature: string) => ({
      send: async () => {
        calls.push({ method: "tx", arg: signature });
        const tx = txs[signature];
        if (tx === "fail") throw new Error("429");
        return tx ?? null;
      },
    }),
  } as unknown as TradeRpc;
  return { rpc, calls };
}

function memoryStore(cursor: string | null = null) {
  const state = { cursor, saved: [] as NewTrade[] };
  const store: TradeStore = {
    cursor: async () => state.cursor,
    save: async (_id, trades, next) => {
      state.cursor = next;
      state.saved.push(...trades);
      return trades.map(toTrade) as Trade[];
    },
    latest: async () => [],
  };
  return { store, state };
}

const ok = (slot: number, logs: string[], err: unknown = null): Tx => ({
  slot: BigInt(slot),
  blockTime: BigInt(1_800_000_000 + slot),
  meta: { err, logMessages: logs },
});

describe("trade scanner", () => {
  it("reads only signatures after the cursor, oldest first, keeping this market's trades of successful transactions", async () => {
    const { rpc, calls } = chain(
      [
        { signature: "s4" },
        { signature: "s3", err: { custom: 1 } },
        { signature: "s2" },
        { signature: "s1" },
      ],
      {
        s1: ok(1, buyLogs(MARKET, OTHER_MARKET, MARKET)),
        s2: ok(2, buyLogs(MARKET), { custom: 2 }),
        s4: ok(4, ["Program log: nothing"]),
      },
    );
    const { store, state } = memoryStore("s0");
    const scan = createTradeScanner({
      rpc,
      programId: PROGRAM,
      store,
      signaturesPerPoll: 100,
      log: () => {},
    });
    const result = await scan({ id: "m", address: MARKET });
    expect(result.backfill).toBe(false);
    expect(result.trades.map((t) => `${t.signature}#${t.index}:${t.ts}`)).toEqual([
      "s1#0:1800000001",
      "s1#2:1800000001",
    ]);
    expect(state.cursor).toBe("s4");
    expect(calls[0]).toEqual({
      method: "sigs",
      arg: { addr: MARKET, opts: { commitment: "confirmed", limit: 100, until: "s0" } },
    });
    // The failed transaction s3 is never fetched.
    expect(calls.slice(1).map((c) => c.arg)).toEqual(["s1", "s2", "s4"]);
  });

  it("keeps what it read before a failed read and resumes after it; a first scan is a backfill", async () => {
    const { rpc } = chain([{ signature: "s3" }, { signature: "s2" }, { signature: "s1" }], {
      s1: ok(1, buyLogs(MARKET)),
      s2: "fail",
      s3: ok(3, buyLogs(MARKET)),
    });
    const { store, state } = memoryStore(null);
    const scan = createTradeScanner({
      rpc,
      programId: PROGRAM,
      store,
      signaturesPerPoll: 100,
      log: () => {},
    });
    const result = await scan({ id: "m", address: MARKET });
    expect(result.backfill).toBe(true);
    expect(result.trades.map((t) => t.signature)).toEqual(["s1"]);
    expect(state.cursor).toBe("s1");
  });
});
