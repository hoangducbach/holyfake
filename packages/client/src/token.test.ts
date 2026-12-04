import { address, createNoopSigner } from "@solana/kit";
import {
  findAssociatedTokenPda,
  getTokenEncoder,
  parseMintToInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { describe, expect, it } from "vitest";
import { mintUsdcInstructions, testUsdcMintAddress, tokenAccountAmount } from "./token";

const AUTHORITY = address("5b4AdtMtSYD9p54ToaBHSJw929Jxn2s7rmgQbEBr5iET");
const WALLET = address("BWnNNADi8ZnoeGeNpSvSw89CPmtmfFxabk6SjqEt3sAw");

describe("test USDC", () => {
  it("lives at an address derived from the mint authority, so setup can find it again", async () => {
    // `solana create-address-with-seed --from <authority> holyfake-usdc <token program>`
    expect(await testUsdcMintAddress(AUTHORITY)).toBe(
      "ATZzcK81AfRtXqMmGBZ6kRQm656tAmBiQ7J4P84tjqaS",
    );
  });

  it("is minted into the wallet's associated account, created first if missing", async () => {
    const mint = await testUsdcMintAddress(AUTHORITY);
    const ixs = await mintUsdcInstructions({
      payer: createNoopSigner(AUTHORITY),
      mintAuthority: createNoopSigner(AUTHORITY),
      mint,
      owner: WALLET,
      amount: 1_000_000_000n,
    });
    const [ata] = await findAssociatedTokenPda({
      owner: WALLET,
      mint,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });
    expect(ixs).toHaveLength(2);
    const mintTo = parseMintToInstruction(
      ixs[1] as unknown as Parameters<typeof parseMintToInstruction>[0],
    );
    expect(mintTo.accounts.token.address).toBe(ata);
    expect(mintTo.data.amount).toBe(1_000_000_000n);
  });

  it("reads the amount of a token account", () => {
    const data = getTokenEncoder().encode({
      mint: AUTHORITY,
      owner: WALLET,
      amount: 42n,
      delegate: null,
      state: 1,
      isNative: null,
      delegatedAmount: 0n,
      closeAuthority: null,
    }) as Uint8Array;
    expect(tokenAccountAmount(data)).toBe(42n);
  });
});
