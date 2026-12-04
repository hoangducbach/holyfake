/**
 * The team's test USDC (devnet and local only): a classic SPL mint with 6 decimals whose mint
 * authority is the resolver key. Used by the setup script, the resolver's treasury top-up and the
 * api faucet.
 */

import {
  type Address,
  createAddressWithSeed,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import {
  getCreateAccountWithSeedInstruction,
  getTransferSolInstruction,
} from "@solana-program/system";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getInitializeMint2Instruction,
  getMintSize,
  getMintToInstruction,
  getTokenDecoder,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";

/** Seed of the test USDC mint address, derived from the mint authority with createAccountWithSeed. */
const USDC_SEED = "holyfake-usdc";
export const USDC_DECIMALS = 6;

/** The address the setup script creates the test USDC mint at, for this mint authority. */
export function testUsdcMintAddress(mintAuthority: Address): Promise<Address> {
  return createAddressWithSeed({
    baseAddress: mintAuthority,
    programAddress: TOKEN_PROGRAM_ADDRESS,
    seed: USDC_SEED,
  });
}

/** Creates the test USDC mint at `testUsdcMintAddress(mintAuthority.address)`, with no freeze authority. */
export async function createTestUsdcInstructions(input: {
  payer: TransactionSigner;
  mintAuthority: TransactionSigner;
  rentLamports: bigint;
}): Promise<Instruction[]> {
  const mint = await testUsdcMintAddress(input.mintAuthority.address);
  return [
    getCreateAccountWithSeedInstruction({
      payer: input.payer,
      newAccount: mint,
      baseAccount: input.mintAuthority,
      base: input.mintAuthority.address,
      seed: USDC_SEED,
      amount: input.rentLamports,
      space: getMintSize(),
      programAddress: TOKEN_PROGRAM_ADDRESS,
    }),
    getInitializeMint2Instruction({
      mint,
      decimals: USDC_DECIMALS,
      mintAuthority: input.mintAuthority.address,
      freezeAuthority: null,
    }),
  ];
}

export const MINT_ACCOUNT_SIZE = getMintSize();

/** The associated token account of `owner` for `mint` (classic SPL Token). */
export async function associatedTokenAddress(owner: Address, mint: Address): Promise<Address> {
  const [found] = await findAssociatedTokenPda({
    owner,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return found;
}

/** Mints `amount` base units into `owner`'s associated account, creating it if missing. */
export async function mintUsdcInstructions(input: {
  payer: TransactionSigner;
  mintAuthority: TransactionSigner;
  mint: Address;
  owner: Address;
  amount: bigint;
}): Promise<Instruction[]> {
  const ata = await associatedTokenAddress(input.owner, input.mint);
  return [
    getCreateAssociatedTokenIdempotentInstruction({
      payer: input.payer,
      ata,
      owner: input.owner,
      mint: input.mint,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    }),
    getMintToInstruction({
      mint: input.mint,
      token: ata,
      mintAuthority: input.mintAuthority,
      amount: input.amount,
    }),
  ];
}

/** Balance of an SPL token account from its raw data. */
export function tokenAccountAmount(data: Uint8Array): bigint {
  return getTokenDecoder().decode(data).amount;
}

/** Moves `lamports` of SOL from the signer `from` to `to`. */
export function transferSolInstruction(
  from: TransactionSigner,
  to: Address,
  lamports: bigint,
): Instruction {
  return getTransferSolInstruction({ source: from, destination: to, amount: lamports });
}
