import type { MarketAccount, MarketStatus } from "@holyfake/client";
import { beforeEach, describe, expect, it } from "vitest";
import {
  type ChainGateway,
  type ChainRow,
  type ChainStore,
  planChainAction,
  runChainSync,
} from "./chain-sync";
import { silentLog } from "./test-support";

const NOW = 1_796_400_000;
const SHA = "ab".repeat(32);

function row(over: Partial<ChainRow> = {}): ChainRow {
  return {
    id: "m1",
    state: "open",
    onchainAddress: null,
    tokenAddress: "Tok",
    referencePool: "Pool",
    p0: "1",
    k: "1.25",
    kBps: 2500,
    durationSec: 3600,
    openTs: NOW + 30,
    closeTs: NOW + 3630,
    p0DataHash: "cd".repeat(32),
    outcome: null,
    settlePrice: null,
    proofSha256: null,
    ...over,
  };
}

function account(state: MarketStatus, settleProofHash = "00".repeat(32)): MarketAccount {
  return { state, settleProofHash } as MarketAccount;
}

const proposedRow = (over: Partial<ChainRow> = {}) =>
  row({
    state: "proposed",
    onchainAddress: "Mkt",
    openTs: NOW - 4000,
    closeTs: NOW - 400,
    outcome: "HOLD",
    settlePrice: "1.3",
    proofSha256: SHA,
    ...over,
  });

describe("planChainAction", () => {
  it("creates a market that is not on chain while its open_ts is still ahead", () => {
    expect(planChainAction(row(), null, NOW)).toEqual({ kind: "create" });
    expect(planChainAction(row({ openTs: NOW }), null, NOW)).toEqual({ kind: "create" });
  });

  it("gives up creating once open_ts has passed, because the program refuses it", () => {
    expect(planChainAction(row({ openTs: NOW - 1 }), null, NOW)).toMatchObject({
      kind: "unreachable",
    });
    expect(planChainAction(row({ state: "closed" }), null, NOW)).toMatchObject({
      kind: "unreachable",
    });
  });

  it("records the address of an account that exists but is not in the database yet", () => {
    expect(planChainAction(row(), account({ kind: "open" }), NOW)).toEqual({ kind: "record" });
  });

  it("proposes a database proposal on an open on-chain market", () => {
    expect(planChainAction(proposedRow(), account({ kind: "open" }), NOW)).toEqual({
      kind: "propose",
    });
    expect(
      planChainAction(proposedRow({ state: "finalized" }), account({ kind: "open" }), NOW),
    ).toEqual({
      kind: "propose",
    });
  });

  it("flags a market the database put under review", () => {
    expect(
      planChainAction(
        proposedRow({ state: "under_review", outcome: null }),
        account({ kind: "open" }),
        NOW,
      ),
    ).toEqual({ kind: "flag" });
  });

  it("does not send a proposal that is already on chain, and finalizes after the challenge", () => {
    const onChain = (challengeEndsAt: number) =>
      account({ kind: "proposed", outcome: 1, challengeEndsAt }, SHA);
    expect(planChainAction(proposedRow(), onChain(NOW + 10), NOW)).toEqual({ kind: "wait" });
    expect(planChainAction(proposedRow(), onChain(NOW), NOW)).toEqual({ kind: "finalize" });
  });

  it("reports a conflict when the chain holds another proof hash", () => {
    const other = account(
      { kind: "proposed", outcome: 0, challengeEndsAt: NOW + 10 },
      "ff".repeat(32),
    );
    expect(planChainAction(proposedRow(), other, NOW)).toMatchObject({ kind: "conflict" });
  });

  it("waits while the market is open or under review on chain, and stops once it is settled", () => {
    expect(planChainAction(row({ onchainAddress: "Mkt" }), account({ kind: "open" }), NOW)).toEqual(
      {
        kind: "wait",
      },
    );
    expect(planChainAction(proposedRow(), account({ kind: "underReview" }), NOW)).toEqual({
      kind: "wait",
    });
    expect(planChainAction(proposedRow(), account({ kind: "finalized", outcome: 1 }), NOW)).toEqual(
      {
        kind: "settled",
      },
    );
    expect(planChainAction(proposedRow(), account({ kind: "voided" }), NOW)).toEqual({
      kind: "settled",
    });
  });
});

/** A chain that applies the program's transitions, and a store holding rows. */
class FakeChain implements ChainGateway {
  accounts = new Map<string, MarketAccount>();
  sent: string[] = [];
  failNext = false;
  now = NOW;
  async marketAddress(r: { tokenAddress: string } & Partial<ChainRow>) {
    return `pda-${r.id}`;
  }
  async mints(address: string): Promise<[string, string, string]> {
    return [`${address}-0`, `${address}-1`, `${address}-2`];
  }
  async read(addresses: string[]) {
    return addresses.map((a) => this.accounts.get(a) ?? null);
  }
  private send(what: string) {
    this.sent.push(what);
    if (this.failNext) {
      this.failNext = false;
      throw new Error("rpc down");
    }
  }
  async create(r: Partial<ChainRow>) {
    this.send(`create ${r.id}`);
    this.accounts.set(`pda-${r.id}`, account({ kind: "open" }));
  }
  async propose(address: string, r: ChainRow) {
    this.send(`propose ${address}`);
    this.accounts.set(
      address,
      account(
        { kind: "proposed", outcome: 1, challengeEndsAt: this.now + 300 },
        r.proofSha256 ?? "",
      ),
    );
  }
  async flag(address: string) {
    this.send(`flag ${address}`);
    this.accounts.set(address, account({ kind: "underReview" }));
  }
  async finalize(address: string) {
    this.send(`finalize ${address}`);
    this.accounts.set(address, account({ kind: "finalized", outcome: 1 }));
  }
}

class FakeChainStore implements ChainStore {
  rows: (ChainRow & { mints: string[] | null; settled: boolean })[] = [];
  async chainPending() {
    return this.rows.filter((r) => !r.settled);
  }
  async setOnchainAddresses(id: string, address: string, mints: [string, string, string]) {
    const r = this.rows.find((x) => x.id === id);
    if (r) Object.assign(r, { onchainAddress: address, mints });
  }
  deleted: string[] = [];
  async deleteOrphan(id: string) {
    this.deleted.push(id);
    this.rows = this.rows.filter((r) => r.id !== id);
  }
  async setOnchainSettled(id: string) {
    const r = this.rows.find((x) => x.id === id);
    if (r) r.settled = true;
  }
}

describe("runChainSync", () => {
  let chain: FakeChain;
  let store: FakeChainStore;
  const deps = (now = NOW) => ({ chain, store, now: () => now, log: silentLog });

  beforeEach(() => {
    chain = new FakeChain();
    store = new FakeChainStore();
  });

  it("creates the market, reads it back and only then stores its address and mints", async () => {
    store.rows.push({ ...row(), mints: null, settled: false });
    const summary = await runChainSync(deps());
    expect(summary).toMatchObject({ created: 1, errors: 0 });
    expect(store.rows[0]).toMatchObject({
      onchainAddress: "pda-m1",
      mints: ["pda-m1-0", "pda-m1-1", "pda-m1-2"],
    });
  });

  it("retries a failed create on the next pass, and never creates twice", async () => {
    store.rows.push({ ...row(), mints: null, settled: false });
    chain.failNext = true;
    expect(await runChainSync(deps())).toMatchObject({ created: 0, errors: 1 });
    expect(store.rows[0]?.onchainAddress).toBeNull();
    await runChainSync(deps(NOW + 10));
    await runChainSync(deps(NOW + 20));
    expect(chain.sent).toEqual(["create m1", "create m1"]);
    expect(store.rows[0]?.onchainAddress).toBe("pda-m1");
  });

  it("records an account that landed although the earlier pass lost track of it", async () => {
    store.rows.push({ ...row(), mints: null, settled: false });
    chain.accounts.set("pda-m1", account({ kind: "open" }));
    await runChainSync(deps());
    expect(chain.sent).toEqual([]);
    expect(store.rows[0]?.onchainAddress).toBe("pda-m1");
  });

  it("proposes once, finalizes after the challenge period, then stops looking at the market", async () => {
    store.rows.push({ ...proposedRow({ onchainAddress: "pda-m1" }), mints: [], settled: false });
    chain.accounts.set("pda-m1", account({ kind: "open" }));
    await runChainSync(deps());
    await runChainSync(deps(NOW + 10));
    expect(chain.sent).toEqual(["propose pda-m1"]);
    await runChainSync(deps(NOW + 300));
    expect(chain.sent).toEqual(["propose pda-m1", "finalize pda-m1"]);
    await runChainSync(deps(NOW + 310));
    expect(store.rows[0]?.settled).toBe(true);
    await runChainSync(deps(NOW + 320));
    expect(chain.sent).toHaveLength(2);
  });

  it("keeps going after one market fails", async () => {
    store.rows.push(
      { ...row({ id: "a" }), mints: null, settled: false },
      { ...row({ id: "b" }), mints: null, settled: false },
    );
    chain.failNext = true;
    expect(await runChainSync(deps())).toMatchObject({ created: 1, errors: 1 });
  });

  it("deletes a market that never reached the chain once its open_ts has passed", async () => {
    store.rows.push({ ...row({ openTs: NOW - 120 }), mints: null, settled: false });
    const summary = await runChainSync(deps());
    expect(summary).toMatchObject({ unreachable: 1, removed: 1 });
    expect(store.deleted).toEqual(["m1"]);
    expect(chain.sent).toEqual([]);
  });
});
