/**
 * Read-only: what each market creation cost its fee payer, from the creating transaction's
 * pre/post balances (rent + fee), for markets listed by the api. Usage:
 *   node --import tsx src/dev/create-cost.ts <rpc url> <api url>
 */
import { address, createSolanaRpc, type Signature } from "@solana/kit";

const [rpcUrl = "https://api.devnet.solana.com", apiUrl = "http://localhost:4000"] =
  process.argv.slice(2);
const rpc = createSolanaRpc(rpcUrl);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const { markets } = (await (await fetch(`${apiUrl}/markets`)).json()) as {
  markets: { id: string; onchainAddress: string | null }[];
};
for (const m of markets) {
  if (!m.onchainAddress) continue;
  const sigs = await rpc.getSignaturesForAddress(address(m.onchainAddress), { limit: 50 }).send();
  const first = sigs.at(-1);
  if (!first) continue;
  await sleep(300);
  const tx = await rpc
    .getTransaction(first.signature as Signature, {
      commitment: "confirmed",
      encoding: "json",
      maxSupportedTransactionVersion: 0,
    })
    .send();
  if (!tx?.meta) continue;
  const paid = BigInt(tx.meta.preBalances[0] ?? 0) - BigInt(tx.meta.postBalances[0] ?? 0);
  console.log(
    `${m.id.slice(0, 8)} ${m.onchainAddress} payer paid ${paid} lamports (fee ${tx.meta.fee}, rent ${paid - BigInt(tx.meta.fee)})`,
  );
  await sleep(300);
}
