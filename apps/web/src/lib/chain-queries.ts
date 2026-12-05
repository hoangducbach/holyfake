"use client";

import { address } from "@solana/kit";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { useWallet } from "@/components/wallet/wallet-provider";
import type { Market, MarketChain } from "@/data/types";
import { readHoldings, readMarket, readWallet } from "./chain";
import { everyMarket } from "./market";
import { useEndedMarkets, useOpenMarkets } from "./queries";

/**
 * Chain reads. The public devnet RPC rate-limits hard, so each read is one batched call, results
 * are cached, the interval is slow, and a person's own transaction refreshes them right away.
 */
const CHAIN_REFRESH_MS = 30_000;
const WALLET_REFRESH_MS = 60_000;

/** After the person's own transaction: re-read their balances and the markets they touched. */
export function refreshAfterTransaction(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ["chain"] });
  void client.invalidateQueries({ queryKey: ["markets"] });
  void client.invalidateQueries({ queryKey: ["market"] });
  void client.invalidateQueries({ queryKey: ["trades"] });
}

export function useMarketRead(chain: MarketChain | null) {
  const { account } = useWallet();
  const owner = account?.address ?? null;
  return useQuery({
    queryKey: ["chain", "market", chain?.address, owner],
    queryFn: () => readMarket(chain as MarketChain, owner ? address(owner) : null),
    enabled: chain !== null,
    refetchInterval: CHAIN_REFRESH_MS,
    staleTime: 10_000,
  });
}

/** The test USDC mint, from any market the API lists. */
export function useUsdcMint(): string | null {
  const open = useOpenMarkets();
  return open.data?.find((m) => m.chain)?.chain?.usdcMint ?? null;
}

export function useWalletRead() {
  const { account } = useWallet();
  const usdcMint = useUsdcMint();
  const owner = account?.address ?? null;
  return useQuery({
    queryKey: ["chain", "wallet", owner, usdcMint],
    queryFn: () => readWallet(address(owner as string), address(usdcMint as string)),
    enabled: owner !== null && usdcMint !== null,
    refetchInterval: WALLET_REFRESH_MS,
    staleTime: 10_000,
  });
}

/** Everything the wallet holds across the markets the API knows, open and ended. */
export function useHoldings() {
  const { account } = useWallet();
  const open = useOpenMarkets();
  const ended = useEndedMarkets();
  const owner = account?.address ?? null;
  const markets: Market[] = everyMarket(open.data ?? [], ended.data ?? []);
  const ids = markets.map((m) => m.id).join(",");
  return useQuery({
    queryKey: ["chain", "holdings", owner, ids],
    queryFn: () => readHoldings(markets, address(owner as string)),
    enabled: owner !== null && open.isSuccess && !ended.isPending,
    refetchInterval: WALLET_REFRESH_MS,
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  });
}

/** Low balances that make "Get test funds" worth offering. */
export const LOW_USDC = 5_000_000n;
export const LOW_LAMPORTS = 10_000_000n;
