import {
  configAddress,
  generated,
  type MarketAccount,
  type MultipleAccountsRpc,
} from "@holyfake/client";
import { type Address, getAddressDecoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { createChainReader } from "./chain-reader";

const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW" as Address;
const addr = (i: number) => getAddressDecoder().decode(new Uint8Array(32).fill(i + 1));
const KEY = addr(200);

const marketBytes = (q: [bigint, bigint, bigint]) =>
  generated.getMarketEncoder().encode({
    tokenMint: KEY,
    referencePool: KEY,
    p0: 1n,
    k: 2n,
    kBps: 2500,
    durationSec: 3600,
    openTs: 1n,
    closeTs: 2n,
    state: { __kind: "Open" },
    openProofHash: new Uint8Array(32),
    settleProofHash: new Uint8Array(32),
    settlePrice: 0n,
    b: 100_000_000n,
    q,
    pClose: [0n, 0n, 0n],
    reviewStartedAt: 0n,
    bump: 1,
    vaultBump: 1,
    mintBumps: new Uint8Array([1, 1, 1]),
  }) as Uint8Array;

const configBytes = () =>
  generated.getConfigEncoder().encode({
    admin: KEY,
    resolver: KEY,
    usdcMint: addr(201),
    treasury: KEY,
    feeBps: 100,
    challengePeriodSec: 300n,
    maxTradeAmount: 1n,
    resolveTimeoutSec: 1n,
    reviewTimeoutSec: 1n,
    bump: 1,
    feeVaultBump: 1,
  }) as Uint8Array;

/** An RPC that counts getMultipleAccounts calls and records the batch sizes. */
function fakeRpc(accounts: Map<string, Uint8Array>) {
  const calls: string[][] = [];
  const state = { fail: false, delayMs: 0 };
  const rpc = {
    getMultipleAccounts: (addresses: string[]) => ({
      send: async () => {
        calls.push([...addresses]);
        if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
        if (state.fail) throw new Error("rpc down");
        return {
          value: addresses.map((a) => {
            const bytes = accounts.get(a);
            return bytes ? { data: [Buffer.from(bytes).toString("base64"), "base64"] } : null;
          }),
        };
      },
    }),
  } as unknown as MultipleAccountsRpc;
  return { rpc, calls, state };
}

async function setup(marketCount = 3, ttlSec = 5) {
  const accounts = new Map<string, Uint8Array>();
  accounts.set(await configAddress(PROGRAM), configBytes());
  for (let i = 0; i < marketCount; i++) accounts.set(addr(i), marketBytes([BigInt(i), 0n, 0n]));
  const fake = fakeRpc(accounts);
  const clock = { ms: 1_000_000 };
  const logs: unknown[] = [];
  const reader = createChainReader({
    rpc: fake.rpc,
    programId: PROGRAM,
    ttlSec,
    nowMs: () => clock.ms,
    log: (_m, e) => logs.push(e),
  });
  return { reader, clock, logs, ...fake };
}

describe("createChainReader", () => {
  it("reads every market and the config in one RPC call", async () => {
    const { reader, calls } = await setup(3);
    const snap = await reader.read([addr(0), addr(1), addr(2)]);
    expect(calls).toHaveLength(1);
    expect(snap?.config.feeBps).toBe(100);
    expect(snap?.config.usdcMint).toBe(addr(201));
    const m = snap?.markets.get(addr(2)) as MarketAccount;
    expect(m.q).toEqual([2n, 0n, 0n]);
    expect(m.b).toBe(100_000_000n);
  });

  it("serves a repeat read from the cache until the ttl passes", async () => {
    const { reader, calls, clock } = await setup(2, 5);
    await reader.read([addr(0), addr(1)]);
    clock.ms += 4_999;
    await reader.read([addr(0), addr(1)]);
    expect(calls).toHaveLength(1);
    clock.ms += 2;
    await reader.read([addr(0), addr(1)]);
    expect(calls).toHaveLength(2);
  });

  it("fetches only the addresses it does not have", async () => {
    const { reader, calls } = await setup(3);
    await reader.read([addr(0)]);
    await reader.read([addr(0), addr(1), addr(2)]);
    expect(calls[1]).toEqual([addr(1), addr(2)]);
  });

  it("shares one call between concurrent reads", async () => {
    const { reader, calls, state } = await setup(2);
    state.delayMs = 10;
    const [a, b] = await Promise.all([reader.read([addr(0), addr(1)]), reader.read([addr(1)])]);
    expect(calls).toHaveLength(1);
    expect(a?.markets.size).toBe(2);
    expect(b?.markets.get(addr(1))).toBeDefined();
  });

  it("batches 100 addresses per RPC call and never one call per market", async () => {
    const { reader, calls } = await setup(150);
    const snap = await reader.read(Array.from({ length: 150 }, (_, i) => addr(i)));
    expect(snap?.markets.size).toBe(150);
    expect(calls.map((c) => c.length)).toEqual([100, 51]);
  });

  it("leaves out a market whose account does not exist", async () => {
    const { reader } = await setup(1);
    const snap = await reader.read([addr(0), addr(50)]);
    expect([...(snap?.markets.keys() ?? [])]).toEqual([addr(0)]);
  });

  it("answers null on an RPC failure, logs once per burst, and retries next time", async () => {
    const { reader, calls, state, logs } = await setup(1);
    state.fail = true;
    expect(await reader.read([addr(0)])).toBeNull();
    expect(await reader.read([addr(0)])).toBeNull();
    expect(await reader.read([addr(0)])).toBeNull();
    expect(calls).toHaveLength(3);
    expect(logs).toHaveLength(1);
    state.fail = false;
    expect((await reader.read([addr(0)]))?.markets.size).toBe(1);
  });

  it("logs again after a success ends the burst", async () => {
    const { reader, state, logs, clock } = await setup(1);
    state.fail = true;
    await reader.read([addr(0)]);
    state.fail = false;
    await reader.read([addr(0)]);
    clock.ms += 10_000;
    state.fail = true;
    await reader.read([addr(0)]);
    expect(logs).toHaveLength(2);
  });
});
