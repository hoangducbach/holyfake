/**
 * Instructions for the resolver, the admin and the permissionless finalize. Used by the resolver
 * service and the setup script; the web does not need them.
 */

import {
  type Address,
  address,
  getAddressEncoder,
  getProgramDerivedAddress,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import { TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  getAdminInitConfigInstruction,
  getPublicFinalizeMarketInstruction,
  getResolverCreateMarketInstruction,
  getResolverFlagReviewInstruction,
  getResolverProposeOutcomeInstruction,
  HOLYFAKE_PROGRAM_ADDRESS,
} from "./generated";
import {
  configAddress,
  feeVaultAddress,
  type MarketAddresses,
  marketAddress,
  marketAddresses,
  type OutcomeIndex,
} from "./pda";

const BPF_LOADER_UPGRADEABLE = address("BPFLoaderUpgradeab1e11111111111111111111111");

/** The upgradeable loader's ProgramData account of a program; admin_init_config reads it. */
export async function programDataAddress(
  programId: Address = HOLYFAKE_PROGRAM_ADDRESS,
): Promise<Address> {
  const [found] = await getProgramDerivedAddress({
    programAddress: BPF_LOADER_UPGRADEABLE,
    seeds: [getAddressEncoder().encode(programId)],
  });
  return found;
}

export interface InitConfigArgs {
  resolver: Address;
  feeBps: number;
  challengePeriodSec: number;
  /** Micro-tokens. */
  maxTradeAmount: bigint;
  resolveTimeoutSec: number;
  reviewTimeoutSec: number;
}

/** admin_init_config. `admin` must be the program's upgrade authority; `treasury` must be owned by `args.resolver`. */
export async function initConfigInstruction(input: {
  admin: TransactionSigner;
  usdcMint: Address;
  treasury: Address;
  args: InitConfigArgs;
  programId?: Address;
}): Promise<Instruction> {
  const programId = input.programId ?? HOLYFAKE_PROGRAM_ADDRESS;
  return getAdminInitConfigInstruction(
    {
      admin: input.admin,
      config: await configAddress(programId),
      feeVault: await feeVaultAddress(programId),
      usdcMint: input.usdcMint,
      treasury: input.treasury,
      program: programId,
      programData: await programDataAddress(programId),
      ...input.args,
    },
    { programAddress: programId },
  );
}

/** Parameters of a new market, in the program's units. */
export interface CreateMarketParams {
  tokenMint: Address;
  referencePool: Address;
  /** Unix seconds; at most 15 minutes ahead of the chain clock and not in the past. */
  openTs: number;
  kBps: number;
  /** At most 24 hours. */
  durationSec: number;
  /** USD × 10^18. */
  p0: bigint;
  /** USD × 10^18, above p0. */
  k: bigint;
  /** Liquidity, micro-USDC. */
  b: bigint;
  /** sha256 of the P0 candle evidence. */
  openProofHash: Uint8Array;
}

/** resolver_create_market, with every account derived. Returns the market's addresses too. */
export async function createMarketInstruction(input: {
  resolver: TransactionSigner;
  usdcMint: Address;
  treasury: Address;
  params: CreateMarketParams;
  programId?: Address;
}): Promise<{ instruction: Instruction; addresses: MarketAddresses }> {
  const programId = input.programId ?? HOLYFAKE_PROGRAM_ADDRESS;
  const p = input.params;
  const market = await marketAddress(p, programId);
  const addresses = await marketAddresses(market, programId);
  const instruction = getResolverCreateMarketInstruction(
    {
      resolver: input.resolver,
      config: await configAddress(programId),
      market,
      mintMiss: addresses.mints[0],
      mintHold: addresses.mints[1],
      mintFake: addresses.mints[2],
      vault: addresses.vault,
      usdcMint: input.usdcMint,
      treasury: input.treasury,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
      tokenMint: p.tokenMint,
      referencePool: p.referencePool,
      openTs: p.openTs,
      kBps: p.kBps,
      durationSec: p.durationSec,
      p0: p.p0,
      k: p.k,
      b: p.b,
      openProofHash: p.openProofHash,
    },
    { programAddress: programId },
  );
  return { instruction, addresses };
}

/** resolver_propose_outcome: outcome, settle price (USD × 10^18) and the proof's sha256. */
export async function proposeOutcomeInstruction(input: {
  resolver: TransactionSigner;
  market: Address;
  outcome: OutcomeIndex;
  settlePrice: bigint;
  settleProofHash: Uint8Array;
  programId?: Address;
}): Promise<Instruction> {
  const programId = input.programId ?? HOLYFAKE_PROGRAM_ADDRESS;
  return getResolverProposeOutcomeInstruction(
    {
      resolver: input.resolver,
      config: await configAddress(programId),
      market: input.market,
      outcome: input.outcome,
      settlePrice: input.settlePrice,
      settleProofHash: input.settleProofHash,
    },
    { programAddress: programId },
  );
}

export async function flagReviewInstruction(input: {
  resolver: TransactionSigner;
  market: Address;
  programId?: Address;
}): Promise<Instruction> {
  const programId = input.programId ?? HOLYFAKE_PROGRAM_ADDRESS;
  return getResolverFlagReviewInstruction(
    { resolver: input.resolver, config: await configAddress(programId), market: input.market },
    { programAddress: programId },
  );
}

/** public_finalize_market: anyone may send it once the challenge period is over. */
export function finalizeInstruction(input: { market: Address; programId?: Address }): Instruction {
  return getPublicFinalizeMarketInstruction(
    { market: input.market },
    { programAddress: input.programId ?? HOLYFAKE_PROGRAM_ADDRESS },
  );
}
