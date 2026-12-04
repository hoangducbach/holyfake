import {
  type Address,
  getAddressEncoder,
  getI64Encoder,
  getProgramDerivedAddress,
  getU16Encoder,
  getU32Encoder,
  getUtf8Encoder,
} from "@solana/kit";
import { HOLYFAKE_PROGRAM_ADDRESS } from "./generated";

/** Seeds from programs/programs/holyfake/src/state.rs. */
const SEED = {
  config: "config:",
  market: "market:",
  mint: "mint:",
  vault: "vault:",
  fees: "fees:",
};

export type OutcomeIndex = 0 | 1 | 2;

/** What identifies a market on chain: the Market PDA seeds. */
export interface MarketKey {
  tokenMint: Address;
  /** Unix seconds. */
  openTs: number;
  kBps: number;
  durationSec: number;
}

/** Every account of one market that a client needs. Mints are in outcome order MISS, HOLD, FAKE. */
export interface MarketAddresses {
  market: Address;
  vault: Address;
  mints: readonly [Address, Address, Address];
}

const utf8 = getUtf8Encoder();
const addressBytes = getAddressEncoder();

async function pda(programAddress: Address, seeds: Uint8Array[]): Promise<Address> {
  const [found] = await getProgramDerivedAddress({ programAddress, seeds });
  return found;
}

export function configAddress(programId: Address = HOLYFAKE_PROGRAM_ADDRESS): Promise<Address> {
  return pda(programId, [utf8.encode(SEED.config) as Uint8Array]);
}

export function feeVaultAddress(programId: Address = HOLYFAKE_PROGRAM_ADDRESS): Promise<Address> {
  return pda(programId, [utf8.encode(SEED.fees) as Uint8Array]);
}

export function marketAddress(
  key: MarketKey,
  programId: Address = HOLYFAKE_PROGRAM_ADDRESS,
): Promise<Address> {
  return pda(programId, [
    utf8.encode(SEED.market) as Uint8Array,
    addressBytes.encode(key.tokenMint) as Uint8Array,
    getI64Encoder().encode(key.openTs) as Uint8Array,
    getU16Encoder().encode(key.kBps) as Uint8Array,
    getU32Encoder().encode(key.durationSec) as Uint8Array,
  ]);
}

export function vaultAddress(
  market: Address,
  programId: Address = HOLYFAKE_PROGRAM_ADDRESS,
): Promise<Address> {
  return pda(programId, [
    utf8.encode(SEED.vault) as Uint8Array,
    addressBytes.encode(market) as Uint8Array,
  ]);
}

export function outcomeMintAddress(
  market: Address,
  outcome: OutcomeIndex,
  programId: Address = HOLYFAKE_PROGRAM_ADDRESS,
): Promise<Address> {
  return pda(programId, [
    utf8.encode(SEED.mint) as Uint8Array,
    addressBytes.encode(market) as Uint8Array,
    Uint8Array.of(outcome),
  ]);
}

export async function marketAddresses(
  market: Address,
  programId: Address = HOLYFAKE_PROGRAM_ADDRESS,
): Promise<MarketAddresses> {
  const [vault, miss, hold, fake] = await Promise.all([
    vaultAddress(market, programId),
    outcomeMintAddress(market, 0, programId),
    outcomeMintAddress(market, 1, programId),
    outcomeMintAddress(market, 2, programId),
  ]);
  return { market, vault, mints: [miss, hold, fake] };
}
