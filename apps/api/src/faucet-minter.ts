import {
  mintUsdcInstructions,
  type SolanaRpc,
  sendInstructions,
  toMicro,
  transferSolInstruction,
} from "@holyfake/client";
import { type Address, address, type TransactionSigner } from "@solana/kit";
import type { FaucetGrant, FaucetMinter } from "./app";
import type { ChainReader } from "./chain-reader";

const LAMPORTS_PER_SOL = 1_000_000_000;
export const solToLamports = (sol: number) => BigInt(Math.round(sol * LAMPORTS_PER_SOL));

/**
 * What one grant sends: SOL only to a wallet holding less than the grant, and nothing at all when
 * the resolver wallet (which pays for every market) would end under its floor.
 */
export function planFaucetGrant(
  balances: { walletLamports: bigint; resolverLamports: bigint },
  rules: { solLamports: bigint; resolverMinLamports: bigint },
): { ok: true; solLamports: bigint } | { ok: false } {
  const solLamports = balances.walletLamports < rules.solLamports ? rules.solLamports : 0n;
  if (balances.resolverLamports - solLamports <= rules.resolverMinLamports) return { ok: false };
  return { ok: true, solLamports };
}

/**
 * Mints test USDC with the resolver key, which is the mint authority and pays the fee, and tops the
 * wallet up with a little SOL in the same transaction. The mint is the USDC mint of the on-chain
 * Config, read through the same cached reader as the market routes.
 */
export function createFaucetMinter({
  rpc,
  signer,
  chain,
  amountUsdc,
  sol,
  resolverMinSol,
}: {
  rpc: SolanaRpc;
  signer: TransactionSigner;
  chain: ChainReader;
  amountUsdc: number;
  sol: number;
  resolverMinSol: number;
}): FaucetMinter {
  const rules = {
    solLamports: solToLamports(sol),
    resolverMinLamports: solToLamports(resolverMinSol),
  };
  return {
    async mint(wallet): Promise<FaucetGrant> {
      const snapshot = await chain.read([]);
      if (!snapshot) throw new Error("Config account could not be read");
      const owner = address(wallet);
      const [walletLamports, resolverLamports] = await Promise.all([
        rpc.getBalance(owner, { commitment: "confirmed" }).send(),
        rpc.getBalance(signer.address, { commitment: "confirmed" }).send(),
      ]);
      const plan = planFaucetGrant(
        { walletLamports: walletLamports.value, resolverLamports: resolverLamports.value },
        rules,
      );
      if (!plan.ok) return { ok: false, reason: "faucet_low_funds" };
      const instructions = await mintUsdcInstructions({
        payer: signer,
        mintAuthority: signer,
        mint: snapshot.config.usdcMint as Address,
        owner,
        amount: toMicro(amountUsdc),
      });
      if (plan.solLamports > 0n) {
        instructions.push(transferSolInstruction(signer, owner, plan.solLamports));
      }
      const signature = await sendInstructions(rpc, signer, instructions);
      return { ok: true, signature, amountSol: Number(plan.solLamports) / LAMPORTS_PER_SOL };
    },
  };
}
