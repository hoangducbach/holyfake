/**
 * Measures the SOL one market creation costs the resolver on the network in SOLANA_RPC_URL:
 * the payer's lamports before and after, split into rent (the lamports now held by the market,
 * its three mints and its vault) and transaction fees (the rest). Local network only.
 *
 * Env: SOLANA_RPC_URL, HOLYFAKE_PROGRAM_ID, RESOLVER_KEYPAIR.
 */
import {
  configAddress,
  createMarketInstruction,
  decodeConfigAccount,
  fetchAccountData,
  sendInstructions,
  signerFromKeypairJson,
  toMicro,
} from "@holyfake/client";
import { config } from "@holyfake/config";
import { address, createSolanaRpc, generateKeyPairSigner } from "@solana/kit";

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
};
const rpc = createSolanaRpc(env("SOLANA_RPC_URL"));
const programId = address(env("HOLYFAKE_PROGRAM_ID"));
const resolver = await signerFromKeypairJson(env("RESOLVER_KEYPAIR"));
const [configData] = await fetchAccountData(rpc, [await configAddress(programId)]);
if (!configData) throw new Error("config missing");
const cfg = decodeConfigAccount(configData);

const slot = await rpc.getSlot({ commitment: "confirmed" }).send();
const now = Number(await rpc.getBlockTime(slot).send());
const { instruction, addresses } = await createMarketInstruction({
  resolver,
  usdcMint: cfg.usdcMint,
  treasury: cfg.treasury,
  programId,
  params: {
    tokenMint: (await generateKeyPairSigner()).address,
    referencePool: (await generateKeyPairSigner()).address,
    openTs: now + 60,
    kBps: 5000,
    durationSec: 14400,
    p0: 10n ** 15n,
    k: 15n * 10n ** 14n,
    b: toMicro(config.pricing.lmsrLiquidityUsdc),
    openProofHash: new Uint8Array(32),
  },
});
const balance = async (a: typeof resolver.address) =>
  (await rpc.getBalance(a, { commitment: "confirmed" }).send()).value;

const before = await balance(resolver.address);
const signature = await sendInstructions(rpc, resolver, [instruction]);
const after = await balance(resolver.address);
const accounts = [addresses.market, ...addresses.mints, addresses.vault];
const rents = await Promise.all(accounts.map(balance));
const rent = rents.reduce((s, x) => s + x, 0n);
const paid = before - after;
const sol = (l: bigint) => (Number(l) / 1e9).toFixed(6);
console.log(`market ${addresses.market} (tx ${signature})`);
console.log(`payer paid ${paid} lamports = ${sol(paid)} SOL`);
console.log(
  `  rent ${rent} lamports = ${sol(rent)} SOL: market ${rents[0]}, mints ${rents[1]} ${rents[2]} ${rents[3]}, vault ${rents[4]}`,
);
console.log(`  fees ${paid - rent} lamports = ${sol(paid - rent)} SOL`);
