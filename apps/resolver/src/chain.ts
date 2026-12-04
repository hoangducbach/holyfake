/** The resolver's Solana calls, built on @holyfake/client. */
import {
  type ConfigAccount,
  configAddress,
  createMarketInstruction,
  decodeConfigAccount,
  decodeMarketAccount,
  fetchAccountData,
  finalizeInstruction,
  flagReviewInstruction,
  hashBytes,
  marketAddress,
  marketAddresses,
  mintUsdcInstructions,
  proposeOutcomeInstruction,
  type SolanaRpc,
  sendInstructions,
  subsidy,
  tokenAccountAmount,
  toUsd18,
} from "@holyfake/client";
import type { Outcome } from "@holyfake/core";
import { type Address, address, type KeyPairSigner } from "@solana/kit";
import type { ChainGateway, ChainRow } from "./chain-sync";

const OUTCOME_INDEX = { MISS: 0, HOLD: 1, FAKE: 2 } as const satisfies Record<Outcome, number>;

export interface SolanaGatewayOptions {
  rpc: SolanaRpc;
  programId: Address;
  resolver: KeyPairSigner;
  /** LMSR liquidity of new markets, micro-USDC. */
  liquidityB: bigint;
  /** Treasury level, micro-USDC, restored by minting test USDC when a subsidy no longer fits. */
  treasuryTarget: bigint;
}

export function createSolanaGateway(options: SolanaGatewayOptions): ChainGateway {
  const { rpc, programId, resolver } = options;
  let cached: ConfigAccount | null = null;

  /** Config is written once by setup, so it is read until found and then kept. */
  async function chainConfig(): Promise<ConfigAccount> {
    if (cached) return cached;
    const [data] = await fetchAccountData(rpc, [await configAddress(programId)]);
    if (!data) throw new Error("program Config not found: run the setup script");
    const config = decodeConfigAccount(data);
    if (config.resolver !== resolver.address) {
      throw new Error(`Config.resolver is ${config.resolver}, not this RESOLVER_KEYPAIR`);
    }
    cached = config;
    return config;
  }

  async function topUpTreasury(config: ConfigAccount): Promise<void> {
    const [data] = await fetchAccountData(rpc, [config.treasury]);
    const balance = data ? tokenAccountAmount(data) : 0n;
    if (balance >= subsidy(options.liquidityB)) return;
    await sendInstructions(
      rpc,
      resolver,
      await mintUsdcInstructions({
        payer: resolver,
        mintAuthority: resolver,
        mint: config.usdcMint,
        owner: resolver.address,
        amount: options.treasuryTarget - balance,
      }),
    );
  }

  return {
    marketAddress: (row: ChainRow) =>
      marketAddress(
        {
          tokenMint: address(row.tokenAddress),
          openTs: row.openTs,
          kBps: row.kBps,
          durationSec: row.durationSec,
        },
        programId,
      ),

    async mints(market) {
      const { mints } = await marketAddresses(address(market), programId);
      const [miss, hold, fake] = mints;
      return [miss, hold, fake];
    },

    async read(addresses) {
      const data = await fetchAccountData(
        rpc,
        addresses.map((a) => address(a)),
      );
      return data.map((d, i) =>
        d ? decodeMarketAccount(address(addresses[i] as string), d) : null,
      );
    },

    async create(row) {
      const config = await chainConfig();
      await topUpTreasury(config);
      const { instruction } = await createMarketInstruction({
        resolver,
        usdcMint: config.usdcMint,
        treasury: config.treasury,
        programId,
        params: {
          tokenMint: address(row.tokenAddress),
          referencePool: address(row.referencePool),
          openTs: row.openTs,
          kBps: row.kBps,
          durationSec: row.durationSec,
          p0: toUsd18(row.p0),
          k: toUsd18(row.k),
          b: options.liquidityB,
          openProofHash: hashBytes(row.p0DataHash),
        },
      });
      await sendInstructions(rpc, resolver, [instruction]);
    },

    async propose(market, row) {
      if (row.outcome === null || row.settlePrice === null || row.proofSha256 === null) {
        throw new Error(`market ${row.id} has no proposal to send`);
      }
      await chainConfig();
      await sendInstructions(rpc, resolver, [
        await proposeOutcomeInstruction({
          resolver,
          market: address(market),
          outcome: OUTCOME_INDEX[row.outcome],
          settlePrice: toUsd18(row.settlePrice),
          settleProofHash: hashBytes(row.proofSha256),
          programId,
        }),
      ]);
    },

    async flag(market) {
      await chainConfig();
      await sendInstructions(rpc, resolver, [
        await flagReviewInstruction({ resolver, market: address(market), programId }),
      ]);
    },

    async finalize(market) {
      await sendInstructions(rpc, resolver, [
        finalizeInstruction({ market: address(market), programId }),
      ]);
    },
  };
}
