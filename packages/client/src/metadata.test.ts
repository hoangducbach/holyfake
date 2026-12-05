import {
  AccountRole,
  type Address,
  address,
  createNoopSigner,
  getAddressEncoder,
} from "@solana/kit";
import { describe, expect, it } from "vitest";
import {
  createMetadataInstruction,
  decodeMetadataAccount,
  decodeMintAuthority,
  metadataAddress,
  metadataCreateCostLamports,
  planMetadata,
  TOKEN_METADATA_PROGRAM_ADDRESS,
  updateMetadataInstruction,
} from "./metadata";

const MINT = address("8FEpqJo6sBLrdkW8JGd7N4KzMARLjMBYeeuRYTDvqPa8");
const AUTHORITY = address("8RXNQTBuDznEu9otaPMV8LP4AyAb7kM6vRJrkNtf1iD");
const PAYER = address("5b4AdtMtSYD9p54ToaBHSJw929Jxn2s7rmgQbEBr5iET");
const SYSTEM = address("11111111111111111111111111111111");

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("Token Metadata program", () => {
  it("is the Metaplex program", () => {
    expect(TOKEN_METADATA_PROGRAM_ADDRESS).toBe("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
  });

  it("puts the test USDC metadata at the address the Solana CLI derives", async () => {
    // wsl: solana find-program-derived-address metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s
    //   string:metadata pubkey:metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s pubkey:<mint>
    expect(await metadataAddress(MINT)).toBe("J2ptLeQ7y8ZkqiqkaaMjYyFsFYF96mjxA8nBdEufjjYE");
  });
});

describe("CreateMetadataAccountV3", () => {
  const build = () =>
    createMetadataInstruction({
      mint: MINT,
      mintAuthority: createNoopSigner(AUTHORITY),
      payer: createNoopSigner(PAYER),
      fields: { name: "AB", symbol: "C", uri: "u" },
    });

  it("serializes discriminator 33, DataV2 with length-prefixed strings and None options, is_mutable, None", async () => {
    const ix = await build();
    expect(ix.programAddress).toBe(TOKEN_METADATA_PROGRAM_ADDRESS);
    expect(hex(ix.data as Uint8Array)).toBe(
      [
        "21", // discriminator 33
        "02000000" + "4142", // name "AB": u32 LE length, utf8
        "01000000" + "43", // symbol "C"
        "01000000" + "75", // uri "u"
        "0000", // seller_fee_basis_points u16 = 0
        "00", // creators None
        "00", // collection None
        "00", // uses None
        "01", // is_mutable true
        "00", // collection_details None
      ].join(""),
    );
  });

  it("encodes is_mutable false and counts multi-byte names by bytes", async () => {
    const ix = await createMetadataInstruction({
      mint: MINT,
      mintAuthority: createNoopSigner(AUTHORITY),
      payer: createNoopSigner(AUTHORITY),
      fields: { name: "é", symbol: "", uri: "" },
      isMutable: false,
    });
    expect(hex(ix.data as Uint8Array)).toBe(
      ["21", "02000000c3a9", "00000000", "00000000", "0000", "00", "00", "00", "00", "00"].join(""),
    );
  });

  it("lists metadata (w), mint, mint authority (signer), payer (w signer), update authority, system program", async () => {
    const ix = await build();
    const metadata = await metadataAddress(MINT);
    expect(ix.accounts?.map((a) => [a.address, a.role])).toEqual([
      [metadata, AccountRole.WRITABLE],
      [MINT, AccountRole.READONLY],
      [AUTHORITY, AccountRole.READONLY_SIGNER],
      [PAYER, AccountRole.WRITABLE_SIGNER],
      [AUTHORITY, AccountRole.READONLY],
      [SYSTEM, AccountRole.READONLY],
    ]);
  });

  it("attaches the signers to their accounts", async () => {
    const ix = await build();
    const signed = (ix.accounts ?? []).filter((a) => "signer" in a);
    expect(signed.map((a) => a.address)).toEqual([AUTHORITY, PAYER]);
  });

  it("defaults the update authority to the mint authority and accepts another", async () => {
    const other = address("BWnNNADi8ZnoeGeNpSvSw89CPmtmfFxabk6SjqEt3sAw");
    const ix = await createMetadataInstruction({
      mint: MINT,
      mintAuthority: createNoopSigner(AUTHORITY),
      payer: createNoopSigner(AUTHORITY),
      updateAuthority: other,
      fields: { name: "", symbol: "", uri: "" },
    });
    expect(ix.accounts?.[4]?.address).toBe(other);
    expect(ix.accounts?.[4]?.role).toBe(AccountRole.READONLY);
    const plain = await build();
    expect(plain.accounts?.[4]?.address).toBe(AUTHORITY);
  });

  it("rejects fields the program would refuse (name 32, symbol 10, uri 200 bytes)", async () => {
    const call = (f: object) =>
      createMetadataInstruction({
        mint: MINT,
        mintAuthority: createNoopSigner(AUTHORITY),
        payer: createNoopSigner(AUTHORITY),
        fields: { name: "n", symbol: "s", uri: "u", ...f },
      });
    await expect(call({ name: "x".repeat(33) })).rejects.toThrow(/name/);
    await expect(call({ symbol: "x".repeat(11) })).rejects.toThrow(/symbol/);
    await expect(call({ uri: "x".repeat(201) })).rejects.toThrow(/uri/);
    await expect(
      call({ name: "x".repeat(32), symbol: "x".repeat(10), uri: "x".repeat(200) }),
    ).resolves.toBeDefined();
  });
});

describe("UpdateMetadataAccountV2", () => {
  it("serializes discriminator 15, Some(DataV2), then None for the three other options", async () => {
    const metadata = await metadataAddress(MINT);
    const ix = updateMetadataInstruction({
      metadata,
      updateAuthority: createNoopSigner(AUTHORITY),
      fields: { name: "AB", symbol: "C", uri: "u" },
    });
    expect(ix.programAddress).toBe(TOKEN_METADATA_PROGRAM_ADDRESS);
    expect(hex(ix.data as Uint8Array)).toBe(
      [
        "0f",
        "01",
        "02000000" + "4142",
        "01000000" + "43",
        "01000000" + "75",
        "0000",
        "00",
        "00",
        "00",
        "00",
        "00",
        "00",
      ].join(""),
    );
    expect(ix.accounts?.map((a) => [a.address, a.role])).toEqual([
      [metadata, AccountRole.WRITABLE],
      [AUTHORITY, AccountRole.READONLY_SIGNER],
    ]);
  });
});

/** What the program stores: Borsh, with name, symbol and uri padded with NUL to 32, 10 and 200 bytes. */
function onChainAccount(f: { name: string; symbol: string; uri: string }, isMutable: boolean) {
  const pad = (s: string, n: number) => {
    const out = new Uint8Array(4 + n);
    new DataView(out.buffer).setUint32(0, n, true);
    out.set(new TextEncoder().encode(s), 4);
    return out;
  };
  const enc = getAddressEncoder();
  return Uint8Array.from([
    4, // Key::MetadataV1
    ...enc.encode(AUTHORITY),
    ...enc.encode(MINT),
    ...pad(f.name, 32),
    ...pad(f.symbol, 10),
    ...pad(f.uri, 200),
    0,
    0, // seller fee
    0, // creators None
    0, // primary sale happened
    isMutable ? 1 : 0,
    0, // edition nonce None
    0, // token standard None
    0, // collection None
    0, // uses None
    0, // collection details None
    0, // programmable config None
  ]);
}

describe("decodeMetadataAccount", () => {
  const f = { name: "Holyfake Test USDC", symbol: "tUSDC", uri: "https://example.org/t.json" };

  it("reads the update authority, mint, is_mutable and the strings without their NUL padding", () => {
    expect(decodeMetadataAccount(onChainAccount(f, true))).toEqual({
      updateAuthority: AUTHORITY,
      mint: MINT,
      ...f,
      isMutable: true,
    });
  });

  it("reads is_mutable false", () => {
    expect(decodeMetadataAccount(onChainAccount(f, false)).isMutable).toBe(false);
  });

  it("refuses data that is not a MetadataV1 account", () => {
    const data = onChainAccount(f, true);
    data[0] = 1;
    expect(() => decodeMetadataAccount(data)).toThrow(/MetadataV1/);
  });
});

describe("planMetadata", () => {
  const wanted = {
    name: "Holyfake Test USDC",
    symbol: "tUSDC",
    uri: "https://example.org/t.json",
  };
  const current = { ...wanted, updateAuthority: AUTHORITY as Address, mint: MINT, isMutable: true };

  it("creates when there is no metadata account", () => {
    expect(planMetadata(null, wanted)).toEqual({ action: "create" });
  });

  it("does nothing when name, symbol and uri match", () => {
    expect(planMetadata(current, wanted)).toEqual({ action: "none" });
  });

  it("reports each differing field and leaves the decision to the caller", () => {
    expect(planMetadata({ ...current, symbol: "USDC", uri: "" }, wanted)).toEqual({
      action: "differs",
      differences: [
        { field: "symbol", current: "USDC", wanted: "tUSDC" },
        { field: "uri", current: "", wanted: "https://example.org/t.json" },
      ],
    });
  });
});

describe("decodeMintAuthority", () => {
  // SPL Mint: COption<Pubkey> mint_authority (u32 tag, 32 bytes), supply u64, decimals, ... 82 bytes.
  const mint = (authority: Address | null) => {
    const data = new Uint8Array(82);
    if (authority) {
      data[0] = 1;
      data.set(getAddressEncoder().encode(authority), 4);
    }
    return data;
  };

  it("reads the mint authority", () => {
    expect(decodeMintAuthority(mint(AUTHORITY))).toBe(AUTHORITY);
  });

  it("is null when minting is disabled", () => {
    expect(decodeMintAuthority(mint(null))).toBeNull();
  });
});

describe("metadataCreateCostLamports", () => {
  it("is the metadata account's rent plus the flat 0.01 SOL Metaplex fee", () => {
    // Devnet simulation of this instruction: the metadata account ended with 11,892,625 lamports,
    // and rent for its 607 bytes is 1,892,625.
    expect(metadataCreateCostLamports(1_892_625n)).toBe(11_892_625n);
  });
});
