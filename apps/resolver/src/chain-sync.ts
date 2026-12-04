/**
 * Mirrors the database's decisions onto the chain. The database row is the source of truth for
 * what should happen (open, proposed with a proof, under review); the chain is read back on every
 * pass to see what already happened, so every step is idempotent and a failed or lost transaction
 * is simply retried by the next pass.
 */
import type { MarketAccount } from "@holyfake/client";
import type { Outcome } from "@holyfake/core";
import type { Logger } from "./types";

/** A market the resolver may still have to act on, as stored. */
export interface ChainRow {
  id: string;
  state: "open" | "closed" | "proposed" | "under_review" | "finalized" | "voided";
  onchainAddress: string | null;
  tokenAddress: string;
  referencePool: string;
  p0: string;
  k: string;
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
  /** sha256 of the P0 candles; the open proof hash on chain. */
  p0DataHash: string;
  outcome: Outcome | null;
  settlePrice: string | null;
  proofSha256: string | null;
}

export type ChainAction =
  | { kind: "create" }
  | { kind: "record" }
  | { kind: "propose" }
  | { kind: "flag" }
  | { kind: "finalize" }
  | { kind: "settled" }
  | { kind: "wait" }
  | { kind: "unreachable"; reason: string }
  | { kind: "conflict"; reason: string };

/** The chain operations the sync needs. Every send waits for confirmation or throws. */
export interface ChainGateway {
  /** The Market PDA of a row. */
  marketAddress(market: ChainMarketParams): Promise<string>;
  mints(address: string): Promise<[string, string, string]>;
  /** Decoded Market accounts in input order, null where none exists. */
  read(addresses: string[]): Promise<(MarketAccount | null)[]>;
  create(market: ChainMarketParams): Promise<void>;
  propose(address: string, row: ChainRow): Promise<void>;
  flag(address: string): Promise<void>;
  finalize(address: string): Promise<void>;
}

export interface ChainStore {
  /**
   * Markets with work possibly left on chain: open and not on chain (created if open_ts is still
   * ahead, removed otherwise), or on chain and not yet seen Finalized or Voided.
   */
  chainPending(nowSec: number): Promise<ChainRow[]>;
  setOnchainAddresses(id: string, address: string, mints: [string, string, string]): Promise<void>;
  setOnchainSettled(id: string): Promise<void>;
  /** Deletes an open market that never reached the chain, with its P0 candles. */
  deleteOrphan(id: string): Promise<void>;
}

/** What the program needs to create a market. */
export type ChainMarketParams = Pick<
  ChainRow,
  | "tokenAddress"
  | "referencePool"
  | "p0"
  | "k"
  | "kBps"
  | "durationSec"
  | "openTs"
  | "closeTs"
  | "p0DataHash"
>;

/**
 * Creates the market on chain unless its account already exists, then reads it back. Returns its
 * addresses only when the account is really there; null otherwise.
 */
export async function openMarketOnChain(
  chain: ChainGateway,
  params: ChainMarketParams,
): Promise<{ address: string; mints: [string, string, string] } | null> {
  const address = await chain.marketAddress(params);
  let [account] = await chain.read([address]);
  if (!account) {
    await chain.create(params);
    [account] = await chain.read([address]);
  }
  if (!account) return null;
  return { address, mints: await chain.mints(address) };
}

const hasProposal = (row: ChainRow) =>
  (row.state === "proposed" || row.state === "finalized") &&
  row.outcome !== null &&
  row.settlePrice !== null &&
  row.proofSha256 !== null;

/** What to do for one market, from its row and its account as read on chain just now. */
export function planChainAction(
  row: ChainRow,
  account: MarketAccount | null,
  nowSec: number,
): ChainAction {
  if (account === null) {
    // The program requires open_ts >= now at creation, so a missed window cannot be retried.
    if (row.state === "open" && nowSec <= row.openTs) return { kind: "create" };
    return { kind: "unreachable", reason: "not on chain and open_ts has passed" };
  }
  if (row.onchainAddress === null) return { kind: "record" };

  switch (account.state.kind) {
    case "open":
      if (hasProposal(row)) return { kind: "propose" };
      if (row.state === "under_review") return { kind: "flag" };
      return { kind: "wait" };
    case "proposed":
      if (row.proofSha256 !== null && account.settleProofHash !== row.proofSha256) {
        return {
          kind: "conflict",
          reason: `chain holds proof ${account.settleProofHash}, database ${row.proofSha256}`,
        };
      }
      return nowSec >= account.state.challengeEndsAt ? { kind: "finalize" } : { kind: "wait" };
    case "underReview":
      return { kind: "wait" };
    case "finalized":
    case "voided":
      return { kind: "settled" };
  }
}

export interface ChainSyncSummary {
  pending: number;
  created: number;
  recorded: number;
  proposed: number;
  flagged: number;
  finalized: number;
  settled: number;
  unreachable: number;
  removed: number;
  conflicts: number;
  errors: number;
}

export interface ChainSyncDeps {
  chain: ChainGateway;
  store: ChainStore;
  now: () => number;
  log: Logger;
}

const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One pass over every pending market: one batched read, then at most one send per market. */
export async function runChainSync(deps: ChainSyncDeps): Promise<ChainSyncSummary> {
  const { chain, store, log } = deps;
  const now = deps.now();
  const rows = await store.chainPending(now);
  const summary: ChainSyncSummary = {
    pending: rows.length,
    created: 0,
    recorded: 0,
    proposed: 0,
    flagged: 0,
    finalized: 0,
    settled: 0,
    unreachable: 0,
    removed: 0,
    conflicts: 0,
    errors: 0,
  };
  if (rows.length === 0) return summary;

  const addresses = await Promise.all(rows.map((r) => r.onchainAddress ?? chain.marketAddress(r)));
  const accounts = await chain.read(addresses);

  const record = async (row: ChainRow, address: string) => {
    await store.setOnchainAddresses(row.id, address, await chain.mints(address));
    row.onchainAddress = address;
  };

  for (const [i, row] of rows.entries()) {
    const address = addresses[i] as string;
    try {
      let action = planChainAction(row, accounts[i] ?? null, now);
      if (action.kind === "record") {
        await record(row, address);
        summary.recorded++;
        action = planChainAction(row, accounts[i] ?? null, now);
      }
      switch (action.kind) {
        case "create": {
          await chain.create(row);
          // Never assume it landed: store the address only once the account reads back.
          const [created] = await chain.read([address]);
          if (created) {
            await record(row, address);
            summary.created++;
            log.info("market created on chain", { marketId: row.id, address });
          }
          break;
        }
        case "propose":
          await chain.propose(address, row);
          summary.proposed++;
          log.info("outcome proposed on chain", {
            marketId: row.id,
            address,
            outcome: row.outcome,
            proofSha256: row.proofSha256,
          });
          break;
        case "flag":
          await chain.flag(address);
          summary.flagged++;
          log.info("market flagged for review on chain", { marketId: row.id, address });
          break;
        case "finalize":
          await chain.finalize(address);
          summary.finalized++;
          log.info("market finalized on chain", { marketId: row.id, address });
          break;
        case "settled":
          await store.setOnchainSettled(row.id);
          summary.settled++;
          break;
        case "unreachable":
          // Its window to be created has closed: nobody could ever trade it, so it must not stay
          // open in the database, take a slot or be listed.
          summary.unreachable++;
          await store.deleteOrphan(row.id);
          summary.removed++;
          log.info("market removed: not on chain and its open_ts has passed", { marketId: row.id });
          break;
        case "conflict":
          summary.conflicts++;
          log.error("chain and database disagree", {
            marketId: row.id,
            address,
            reason: action.reason,
          });
          break;
        case "wait":
        case "record":
          break;
      }
    } catch (error) {
      summary.errors++;
      log.error("chain sync failed for market", {
        marketId: row.id,
        address,
        error: describeError(error),
      });
    }
  }
  return summary;
}
