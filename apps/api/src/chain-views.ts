import { marketAddresses } from "@holyfake/client";
import { type Address, isAddress } from "@solana/kit";
import type { ChainReader } from "./chain-reader";
import type { MarketChain } from "./market-response";
import type { MarketRow } from "./markets";

/**
 * The chain data of every row that has an on-chain address, keyed by row id, from one read for all
 * of them. A row without an address (or with one that is not base58) is absent. If the read fails
 * the entries still carry the PDA-derived mints but no account. Empty when chain reads are off.
 */
export async function buildChainViews(
  reader: ChainReader | undefined,
  rows: readonly MarketRow[],
): Promise<Map<string, MarketChain>> {
  const views = new Map<string, MarketChain>();
  if (!reader) return views;
  const onchain = rows.filter(
    (r): r is MarketRow & { onchainAddress: string } =>
      r.onchainAddress !== null && isAddress(r.onchainAddress),
  );
  if (onchain.length === 0) return views;
  const snapshot = await reader.read([...new Set(onchain.map((r) => r.onchainAddress))]);
  for (const r of onchain) {
    const { mints } = await marketAddresses(r.onchainAddress as Address, reader.programId);
    views.set(r.id, {
      onchainAddress: r.onchainAddress,
      programId: reader.programId,
      mints: { miss: mints[0], hold: mints[1], fake: mints[2] },
      account: snapshot?.markets.get(r.onchainAddress) ?? null,
      config: snapshot?.config ?? null,
    });
  }
  return views;
}
