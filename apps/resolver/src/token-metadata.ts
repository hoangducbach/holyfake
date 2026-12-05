/**
 * Gives the test USDC mint a name in explorers and wallets (Metaplex Token Metadata), idempotent:
 *
 *   - no metadata account yet: creates it (the mint authority signs, pays and becomes update authority)
 *   - metadata equals the values below: prints it and sends nothing
 *   - metadata differs: prints the differences and sends nothing, unless run with --update, which
 *     sends UpdateMetadataAccountV2 (the update authority must be this RESOLVER_KEYPAIR)
 *
 * Reads SOLANA_RPC_URL and RESOLVER_KEYPAIR from the environment, and optionally USDC_MINT (default:
 * the mint setup.ts derives from the resolver key). Prints only public information.
 *
 *   docker compose run --rm --build token-metadata [--update]
 */
import {
  createLimitedRpc,
  createMetadataInstruction,
  decodeMetadataAccount,
  decodeMintAuthority,
  fetchAccountData,
  METADATA_ACCOUNT_SIZE,
  metadataAddress,
  metadataCreateCostLamports,
  planMetadata,
  sendInstructions,
  signerFromKeypairJson,
  type TokenMetadataFields,
  testUsdcMintAddress,
  updateMetadataInstruction,
} from "@holyfake/client";
import { config, EnvError, parseEnv } from "@holyfake/config";
import { type Address, address } from "@solana/kit";
import { z } from "zod";

/** What the token should show. The uri is served from the public repo once the owner has pushed it. */
const WANTED: TokenMetadataFields = {
  name: "Holyfake Test USDC",
  symbol: "tUSDC",
  uri: "https://raw.githubusercontent.com/hoangducbach/holyfake/main/docs/token/tusdc.json",
};

const envSchema = z.object({
  SOLANA_RPC_URL: z.url(),
  RESOLVER_KEYPAIR: z.string().min(1),
  USDC_MINT: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
      .optional(),
  ),
});

const say = (line: string) => console.log(line);

function showFields(label: string, f: TokenMetadataFields): void {
  say(`# ${label}name   ${f.name}`);
  say(`# ${label}symbol ${f.symbol}`);
  say(`# ${label}uri    ${f.uri}`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => a !== "--update");
  if (unknown.length > 0) throw new Error(`unknown argument ${unknown[0]} (only --update exists)`);
  const update = args.includes("--update");

  const env = parseEnv(envSchema, process.env);
  const rpc = createLimitedRpc(env.SOLANA_RPC_URL, config.chain.rpc);
  const signer = await signerFromKeypairJson(env.RESOLVER_KEYPAIR);
  const mint: Address = env.USDC_MINT
    ? address(env.USDC_MINT)
    : await testUsdcMintAddress(signer.address);
  const metadata = await metadataAddress(mint);
  say(`# mint      ${mint}`);
  say(`# metadata  ${metadata}`);
  say(`# signer    ${signer.address}`);

  const [mintData, metadataData] = await fetchAccountData(rpc, [mint, metadata]);
  if (!mintData) throw new Error(`mint ${mint} does not exist on ${env.SOLANA_RPC_URL}`);
  const mintAuthority = decodeMintAuthority(mintData);
  if (mintAuthority !== signer.address) {
    throw new Error(
      `RESOLVER_KEYPAIR (${signer.address}) is not the mint authority (${mintAuthority ?? "none"})`,
    );
  }

  const current = metadataData ? decodeMetadataAccount(metadataData) : null;
  const plan = planMetadata(current, WANTED);

  if (plan.action === "create") {
    const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(METADATA_ACCOUNT_SIZE)).send();
    const cost = metadataCreateCostLamports(rent);
    const { value: balance } = await rpc.getBalance(signer.address).send();
    say(
      `# cost      ${Number(cost) / 1e9} SOL (rent plus Metaplex fee), balance ${Number(balance) / 1e9} SOL`,
    );
    if (balance < cost + 5_000n)
      throw new Error("the signer holds too little SOL for the metadata account");
    const signature = await sendInstructions(rpc, signer, [
      await createMetadataInstruction({
        mint,
        mintAuthority: signer,
        payer: signer,
        fields: WANTED,
        isMutable: true,
      }),
    ]);
    showFields("", WANTED);
    say(`# metadata created (${signature})`);
    return;
  }

  // An existing account is the only case left.
  if (!current) throw new Error("unreachable: no metadata account and nothing to create");
  showFields("", current);
  say(`# update authority ${current.updateAuthority}, mutable ${current.isMutable}`);
  if (plan.action === "none") {
    say("# metadata is up to date, nothing sent");
    return;
  }
  say("# metadata differs from the wanted values:");
  for (const d of plan.differences) {
    say(`#   ${d.field}: on chain "${d.current}", wanted "${d.wanted}"`);
  }
  if (!update) {
    say("# nothing sent; run again with --update to overwrite them");
    return;
  }
  if (current.updateAuthority !== signer.address) {
    throw new Error(`update authority is ${current.updateAuthority}, not this RESOLVER_KEYPAIR`);
  }
  if (!current.isMutable) throw new Error("the metadata is immutable and cannot be updated");
  const signature = await sendInstructions(rpc, signer, [
    updateMetadataInstruction({ metadata, updateAuthority: signer, fields: WANTED }),
  ]);
  showFields("", WANTED);
  say(`# metadata updated (${signature})`);
}

try {
  await main();
} catch (error) {
  if (error instanceof EnvError) console.error(error.message);
  else
    console.error(
      `token-metadata failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  process.exit(1);
}
