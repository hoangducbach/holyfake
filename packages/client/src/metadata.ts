/**
 * Metaplex Token Metadata for the test USDC mint, so explorers and wallets show a name instead of
 * "Unknown Token". Built by hand (no mpl-token-metadata dependency) against the program's own
 * generated client: github.com/metaplex-foundation/mpl-token-metadata,
 * clients/js/src/generated/instructions/{createMetadataAccountV3,updateMetadataAccountV2}.ts,
 * types/dataV2.ts and accounts/metadata.ts.
 */

import {
  AccountRole,
  type AccountSignerMeta,
  type Address,
  address,
  getAddressDecoder,
  getAddressEncoder,
  getProgramDerivedAddress,
  getU16Encoder,
  getU32Encoder,
  getUtf8Decoder,
  getUtf8Encoder,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";

export const TOKEN_METADATA_PROGRAM_ADDRESS = address(
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s",
);
const SYSTEM_PROGRAM_ADDRESS = address("11111111111111111111111111111111");

/** `Key::MetadataV1` in the program's state. */
const METADATA_V1_KEY = 4;
const CREATE_METADATA_ACCOUNT_V3 = 33;
const UPDATE_METADATA_ACCOUNT_V2 = 15;

/** MAX_NAME_LENGTH, MAX_SYMBOL_LENGTH, MAX_URI_LENGTH in the program's state/metadata.rs, in bytes. */
const MAX_BYTES = { name: 32, symbol: 10, uri: 200 } as const;

export interface TokenMetadataFields {
  name: string;
  symbol: string;
  uri: string;
}

const utf8 = getUtf8Encoder();
const addressBytes = getAddressEncoder();
const u16 = getU16Encoder();
const u32 = getU32Encoder();

/** The Metadata PDA of a mint: seeds ["metadata", metadata program id, mint]. */
export async function metadataAddress(mint: Address): Promise<Address> {
  const [found] = await getProgramDerivedAddress({
    programAddress: TOKEN_METADATA_PROGRAM_ADDRESS,
    seeds: [
      utf8.encode("metadata"),
      addressBytes.encode(TOKEN_METADATA_PROGRAM_ADDRESS),
      addressBytes.encode(mint),
    ],
  });
  return found;
}

/** A signing account the transaction builder can find the signer on. */
function signerMeta(signer: TransactionSigner, writable: boolean): AccountSignerMeta {
  const role = writable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER;
  return { address: signer.address, role, signer };
}

/** Borsh string: u32 LE byte length, then UTF-8. */
function borshString(value: string): Uint8Array {
  const body = utf8.encode(value);
  return Uint8Array.from([...u32.encode(body.length), ...body]);
}

function checkLengths(fields: TokenMetadataFields): void {
  for (const key of ["name", "symbol", "uri"] as const) {
    const bytes = utf8.encode(fields[key]).length;
    if (bytes > MAX_BYTES[key]) {
      throw new Error(
        `token ${key} is ${bytes} bytes, the program accepts at most ${MAX_BYTES[key]}`,
      );
    }
  }
}

/** DataV2 with no royalties, creators, collection or uses. */
function dataV2(fields: TokenMetadataFields): Uint8Array {
  return Uint8Array.from([
    ...borshString(fields.name),
    ...borshString(fields.symbol),
    ...borshString(fields.uri),
    ...u16.encode(0),
    0, // creators None
    0, // collection None
    0, // uses None
  ]);
}

/**
 * CreateMetadataAccountV3. `mintAuthority` signs; `payer` pays the rent and the protocol fee (they
 * may be the same signer). The rent sysvar account is optional and left out.
 */
export async function createMetadataInstruction(input: {
  mint: Address;
  mintAuthority: TransactionSigner;
  payer: TransactionSigner;
  /** Defaults to the mint authority. */
  updateAuthority?: Address;
  fields: TokenMetadataFields;
  /** Defaults to true, so the URI can be corrected later. */
  isMutable?: boolean;
}): Promise<Instruction> {
  checkLengths(input.fields);
  return {
    programAddress: TOKEN_METADATA_PROGRAM_ADDRESS,
    accounts: [
      { address: await metadataAddress(input.mint), role: AccountRole.WRITABLE },
      { address: input.mint, role: AccountRole.READONLY },
      signerMeta(input.mintAuthority, false),
      signerMeta(input.payer, true),
      {
        address: input.updateAuthority ?? input.mintAuthority.address,
        role: AccountRole.READONLY,
      },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ],
    data: Uint8Array.from([
      CREATE_METADATA_ACCOUNT_V3,
      ...dataV2(input.fields),
      input.isMutable === false ? 0 : 1,
      0, // collection_details None
    ]),
  };
}

/** UpdateMetadataAccountV2 that replaces the data and changes nothing else. */
export function updateMetadataInstruction(input: {
  metadata: Address;
  updateAuthority: TransactionSigner;
  fields: TokenMetadataFields;
}): Instruction {
  checkLengths(input.fields);
  return {
    programAddress: TOKEN_METADATA_PROGRAM_ADDRESS,
    accounts: [
      { address: input.metadata, role: AccountRole.WRITABLE },
      signerMeta(input.updateAuthority, false),
    ],
    data: Uint8Array.from([
      UPDATE_METADATA_ACCOUNT_V2,
      1, // data Some
      ...dataV2(input.fields),
      0, // new_update_authority None
      0, // primary_sale_happened None
      0, // is_mutable None
    ]),
  };
}

export interface DecodedMetadata extends TokenMetadataFields {
  updateAuthority: Address;
  mint: Address;
  isMutable: boolean;
}

/**
 * The leading fields of a Metadata account: key, update authority, mint, name, symbol, uri, seller
 * fee, creators, primary_sale_happened, is_mutable. The program stores the three strings padded
 * with NUL to their maximum length; the padding is dropped.
 */
export function decodeMetadataAccount(data: Uint8Array): DecodedMetadata {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const addressDecoder = getAddressDecoder();
  const textDecoder = getUtf8Decoder();
  if (data[0] !== METADATA_V1_KEY) throw new Error("account data is not a MetadataV1 account");
  let offset = 1; // key
  const updateAuthority = addressDecoder.decode(data, offset);
  offset += 32;
  const mint = addressDecoder.decode(data, offset);
  offset += 32;
  const readString = (): string => {
    const length = view.getUint32(offset, true);
    const text = textDecoder.decode(data.subarray(offset + 4, offset + 4 + length));
    offset += 4 + length;
    return text.replace(/\0+$/, "");
  };
  const name = readString();
  const symbol = readString();
  const uri = readString();
  offset += 2; // seller_fee_basis_points
  if (view.getUint8(offset++) === 1) {
    offset += 4 + view.getUint32(offset, true) * 34; // creators: address, verified, share
  }
  offset += 1; // primary_sale_happened
  return { updateAuthority, mint, name, symbol, uri, isMutable: view.getUint8(offset) === 1 };
}

/** MAX_METADATA_LEN: the program always allocates the account at its maximum size. */
export const METADATA_ACCOUNT_SIZE = 607;
/** The Metaplex protocol fee of CreateMetadataAccountV3, as the deployed program charged it in a devnet simulation. */
const CREATE_FEE_LAMPORTS = 10_000_000n;

/**
 * What CreateMetadataAccountV3 takes from the payer, excluding the transaction fee: the rent of the
 * metadata account (`rentLamports`, the cluster's minimum for METADATA_ACCOUNT_SIZE bytes) plus the
 * flat 0.01 SOL protocol fee.
 */
export function metadataCreateCostLamports(rentLamports: bigint): bigint {
  return rentLamports + CREATE_FEE_LAMPORTS;
}

/** The mint authority of a classic SPL mint account, or null once minting is disabled. */
export function decodeMintAuthority(data: Uint8Array): Address | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  // COption<Pubkey>: u32 tag, then the 32 bytes.
  return view.getUint32(0, true) === 1 ? getAddressDecoder().decode(data, 4) : null;
}

export type MetadataPlan =
  | { action: "create" }
  | { action: "none" }
  | {
      action: "differs";
      differences: { field: keyof TokenMetadataFields; current: string; wanted: string }[];
    };

/** What a run should do: create when absent, nothing when equal, else report the differences. */
export function planMetadata(
  current: TokenMetadataFields | null,
  wanted: TokenMetadataFields,
): MetadataPlan {
  if (!current) return { action: "create" };
  const differences = (["name", "symbol", "uri"] as const)
    .filter((field) => current[field] !== wanted[field])
    .map((field) => ({ field, current: current[field], wanted: wanted[field] }));
  return differences.length === 0 ? { action: "none" } : { action: "differs", differences };
}
