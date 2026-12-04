import {
  associatedTokenAddress,
  configAddress,
  decodeConfigAccount,
  decodeMarketAccount,
  fetchAccountData,
  type MarketAccount,
  tokenAccountAmount,
} from "@holyfake/client";
import {
  type Address,
  address,
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  getBase64Encoder,
  type RpcTransport,
} from "@solana/kit";
import type { Market, MarketChain } from "@/data/types";
import { withBackoff } from "./rpc-backoff";

export const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com";
/** The only cluster this app trades on. */
export const CHAIN = "solana:devnet" as const;

export const rpc = createSolanaRpcFromTransport(
  withBackoff<Parameters<RpcTransport>[0]>(createDefaultRpcTransport({ url: RPC_URL })),
);

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export type Balances = readonly [bigint, bigint, bigint];

/** A market's account, the trading limits from Config, and the wallet's three outcome balances. */
export interface MarketRead {
  account: MarketAccount;
  feeBps: number;
  /** Largest token amount one buy or sell may move, micro-tokens. */
  maxTradeAmount: bigint;
  /** Zero for each when no wallet is connected. */
  balances: Balances;
}

const amountOf = (data: Uint8Array | null | undefined): bigint =>
  data ? tokenAccountAmount(data) : 0n;

function outcomeAccounts(chain: MarketChain, owner: Address): Promise<Address[]> {
  return Promise.all(
    [chain.mints.miss, chain.mints.hold, chain.mints.fake].map((mint) =>
      associatedTokenAddress(owner, address(mint)),
    ),
  );
}

/** One RPC call: Market, Config and, with a wallet, its three outcome token accounts. */
export async function readMarket(chain: MarketChain, owner: Address | null): Promise<MarketRead> {
  const market = address(chain.address);
  const config = await configAddress(address(chain.programId));
  const atas = owner ? await outcomeAccounts(chain, owner) : [];
  const [marketData, configData, ...balanceData] = await fetchAccountData(rpc, [
    market,
    config,
    ...atas,
  ]);
  if (!marketData || !configData) throw new Error("market account not found");
  const cfg = decodeConfigAccount(configData);
  return {
    account: decodeMarketAccount(market, marketData),
    feeBps: cfg.feeBps,
    maxTradeAmount: cfg.maxTradeAmount,
    balances: [amountOf(balanceData[0]), amountOf(balanceData[1]), amountOf(balanceData[2])],
  };
}

export interface WalletRead {
  lamports: bigint;
  usdc: bigint;
}

/** One RPC call: the wallet's SOL (its own account) and its test USDC account. */
export async function readWallet(owner: Address, usdcMint: Address): Promise<WalletRead> {
  const usdcAccount = await associatedTokenAddress(owner, usdcMint);
  const { value } = await rpc
    .getMultipleAccounts([owner, usdcAccount], { encoding: "base64", commitment: "confirmed" })
    .send();
  const [own, usdc] = value;
  return {
    lamports: own ? BigInt(own.lamports) : 0n,
    usdc: usdc ? tokenAccountAmount(getBase64Encoder().encode(usdc.data[0]) as Uint8Array) : 0n,
  };
}

export interface HeldMarket {
  market: Market & { chain: MarketChain };
  account: MarketAccount;
  balances: Balances;
}

/**
 * Every market the API lists, with the wallet's balances and the market's state from the chain.
 * Four accounts per market, 100 per RPC call. Markets where the wallet holds nothing are left out.
 */
export async function readHoldings(
  markets: readonly Market[],
  owner: Address,
): Promise<HeldMarket[]> {
  const onChain = markets.filter((m): m is HeldMarket["market"] => m.chain !== null);
  const addresses = (
    await Promise.all(
      onChain.map(async (m) => [
        address(m.chain.address),
        ...(await outcomeAccounts(m.chain, owner)),
      ]),
    )
  ).flat();
  const data = await fetchAccountData(rpc, addresses);
  const out: HeldMarket[] = [];
  onChain.forEach((market, i) => {
    const [marketData, a, b, c] = data.slice(i * 4, i * 4 + 4);
    const balances = [amountOf(a), amountOf(b), amountOf(c)] as const;
    if (!marketData || balances.every((x) => x === 0n)) return;
    out.push({
      market,
      account: decodeMarketAccount(address(market.chain.address), marketData),
      balances,
    });
  });
  return out;
}
