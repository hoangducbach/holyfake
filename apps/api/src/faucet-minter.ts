import { mintUsdcInstructions, type SolanaRpc, sendInstructions, toMicro } from "@holyfake/client";
import { type Address, address, type TransactionSigner } from "@solana/kit";
import type { FaucetMinter } from "./app";
import type { ChainReader } from "./chain-reader";

/**
 * Mints test USDC with the resolver key, which is the mint authority and pays the fee. The mint is
 * the USDC mint of the on-chain Config, read through the same cached reader as the market routes.
 */
export function createFaucetMinter({
  rpc,
  signer,
  chain,
  amountUsdc,
}: {
  rpc: SolanaRpc;
  signer: TransactionSigner;
  chain: ChainReader;
  amountUsdc: number;
}): FaucetMinter {
  return {
    async mint(wallet) {
      const snapshot = await chain.read([]);
      if (!snapshot) throw new Error("Config account could not be read");
      const instructions = await mintUsdcInstructions({
        payer: signer,
        mintAuthority: signer,
        mint: snapshot.config.usdcMint as Address,
        owner: address(wallet),
        amount: toMicro(amountUsdc),
      });
      return sendInstructions(rpc, signer, instructions);
    },
  };
}
