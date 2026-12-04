import {
  type ConfigAccount,
  configAddress,
  decodeConfigAccount,
  decodeMarketAccount,
  fetchAccountData,
  type MarketAccount,
  type MultipleAccountsRpc,
} from "@holyfake/client";
import type { Address } from "@solana/kit";

export interface ChainSnapshot {
  config: ConfigAccount;
  /** Keyed by address. A market whose account is missing or unreadable is absent. */
  markets: ReadonlyMap<string, MarketAccount>;
}

export interface ChainReader {
  programId: Address;
  /** null when the chain cannot be read right now. Never throws. */
  read(addresses: readonly string[]): Promise<ChainSnapshot | null>;
}

export interface ChainReaderOptions {
  rpc: MultipleAccountsRpc;
  programId: Address;
  ttlSec: number;
  nowMs?: () => number;
  /** Called once per failure burst, not once per failed read. */
  log?: (message: string, error: unknown) => void;
}

/** One cached account: the raw bytes (null if the account does not exist), shared while in flight. */
interface Entry {
  data: Promise<Uint8Array | null>;
  expiresAt: number;
}

/**
 * Reads Market and Config accounts for the list and detail routes. Every address not cached goes
 * into one fetchAccountData call (which batches 100 per RPC), and each result is reused for
 * `ttlSec`, in flight too, so concurrent requests share one fetch.
 */
export function createChainReader({
  rpc,
  programId,
  ttlSec,
  nowMs = Date.now,
  log = (message, error) => console.error(JSON.stringify({ msg: message, error: String(error) })),
}: ChainReaderOptions): ChainReader {
  const cache = new Map<string, Entry>();
  let failing = false;
  let configKey: Promise<Address> | undefined;

  async function read(addresses: readonly string[]): Promise<ChainSnapshot | null> {
    configKey ??= configAddress(programId);
    const config = await configKey;
    const wanted = [...new Set([config, ...addresses])];
    const now = nowMs();

    const missing = wanted.filter((a) => {
      const hit = cache.get(a);
      return !hit || hit.expiresAt <= now;
    });
    if (missing.length > 0) {
      const batch = fetchAccountData(rpc, missing as Address[]);
      const expiresAt = now + ttlSec * 1000;
      missing.forEach((a, i) => {
        const entry: Entry = { data: batch.then((rows) => rows[i] ?? null), expiresAt };
        cache.set(a, entry);
        // A failed fetch must not stay cached: the next request retries.
        entry.data.catch(() => {
          if (cache.get(a) === entry) cache.delete(a);
        });
      });
    }

    try {
      const rows = await Promise.all(
        wanted.map(async (a) => [a, await cache.get(a)?.data] as const),
      );
      failing = false;
      const byAddress = new Map(rows);
      const configData = byAddress.get(config);
      if (!configData) return null;
      const markets = new Map<string, MarketAccount>();
      for (const a of addresses) {
        const data = byAddress.get(a);
        if (!data) continue;
        try {
          markets.set(a, decodeMarketAccount(a as Address, data));
        } catch {
          // An account that is not a Market is left out; the row keeps its placeholder.
        }
      }
      return { config: decodeConfigAccount(configData), markets };
    } catch (error) {
      if (!failing) log("chain read failed, using placeholder prices", error);
      failing = true;
      return null;
    }
  }

  return { programId, read };
}
