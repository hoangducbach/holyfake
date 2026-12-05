import type { SolanaRpc } from "@holyfake/client";
import type { Trade } from "@holyfake/core";
import { type Address, address, type Signature } from "@solana/kit";
import type { NewTrade, TradeStore } from "./pg-trades";
import { tradedEventsFromLogs } from "./trade-events";

export type TradeRpc = Pick<SolanaRpc, "getSignaturesForAddress" | "getTransaction">;

/** A market with an on-chain address. */
export interface ChainMarket {
  id: string;
  address: string;
}

export interface ScanResult {
  /** Trades stored by this scan, in chain order. */
  trades: Trade[];
  /** The market's first scan: its trades are history, not news. */
  backfill: boolean;
}

export type Scan = (market: ChainMarket) => Promise<ScanResult>;

/**
 * Reads the transactions of a market's address that are newer than its cursor: one
 * getSignaturesForAddress page, then getTransaction for each signature that did not fail, oldest
 * first. A failed getTransaction stops the scan; what was read before it is kept, and the next
 * scan resumes after it. A first scan reads only the newest page, as history.
 */
export function createTradeScanner({
  rpc,
  programId,
  store,
  signaturesPerPoll,
  log,
}: {
  rpc: TradeRpc;
  programId: Address;
  store: TradeStore;
  signaturesPerPoll: number;
  log: (msg: string, fields?: Record<string, unknown>) => void;
}): Scan {
  return async (market) => {
    const cursor = await store.cursor(market.id);
    const page = await rpc
      .getSignaturesForAddress(address(market.address), {
        commitment: "confirmed",
        limit: signaturesPerPoll,
        ...(cursor ? { until: cursor as Signature } : {}),
      })
      .send();
    const found: NewTrade[] = [];
    let read: string | null = null;
    for (const entry of [...page].reverse()) {
      if (entry.err === null) {
        try {
          const tx = await rpc
            .getTransaction(entry.signature, {
              commitment: "confirmed",
              encoding: "json",
              maxSupportedTransactionVersion: 0,
            })
            .send();
          if (!tx) throw new Error("transaction not found yet");
          if (tx.meta && tx.meta.err === null) {
            for (const { market: of, ...event } of tradedEventsFromLogs(
              tx.meta.logMessages ?? [],
              programId,
            )) {
              if (of !== market.address) continue;
              found.push({
                ...event,
                signature: entry.signature,
                slot: Number(tx.slot),
                ts: Number(tx.blockTime ?? entry.blockTime ?? 0),
              });
            }
          }
        } catch (error) {
          log("trade scan stopped", { market: market.id, error: String(error) });
          break;
        }
      }
      read = entry.signature;
    }
    const trades = read ? await store.save(market.id, found, read) : [];
    return { trades, backfill: cursor === null };
  };
}
