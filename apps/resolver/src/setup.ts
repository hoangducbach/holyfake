/**
 * One-time chain setup, idempotent: a second run changes nothing and prints the same addresses.
 *
 *   1. test USDC mint (6 decimals, mint authority = resolver) at an address derived from the
 *      resolver key, so a rerun finds it
 *   2. treasury = the resolver's USDC associated account, topped up to chain.treasuryFundUsdc when
 *      it holds less than half of that
 *   3. admin_init_config with the values in packages/config (admin = the program's upgrade authority)
 *
 * Reads SOLANA_RPC_URL, ADMIN_KEYPAIR, RESOLVER_KEYPAIR and optionally HOLYFAKE_PROGRAM_ID from the
 * environment. Prints only public addresses. The admin key pays for everything here.
 *
 *   docker compose run --rm --build setup
 */
import {
  associatedTokenAddress,
  type ConfigAccount,
  configAddress,
  createLimitedRpc,
  createTestUsdcInstructions,
  decodeConfigAccount,
  feeVaultAddress,
  fetchAccountData,
  fromUsdc,
  initConfigInstruction,
  MINT_ACCOUNT_SIZE,
  mintUsdcInstructions,
  sendInstructions,
  signerFromKeypairJson,
  testUsdcMintAddress,
  tokenAccountAmount,
  toMicro,
} from "@holyfake/client";
import { config, EnvError, parseEnv, setupEnvSchema } from "@holyfake/config";
import { type Address, address } from "@solana/kit";

const say = (line: string) => console.log(line);

async function main(): Promise<void> {
  const env = parseEnv(setupEnvSchema, process.env);
  const rpc = createLimitedRpc(env.SOLANA_RPC_URL, config.chain.rpc);
  const programId = address(env.HOLYFAKE_PROGRAM_ID);
  const admin = await signerFromKeypairJson(env.ADMIN_KEYPAIR);
  // One key may hold both roles; a transaction then needs one signer, not two for one address.
  const resolverKey = await signerFromKeypairJson(env.RESOLVER_KEYPAIR);
  const resolver = resolverKey.address === admin.address ? admin : resolverKey;

  const program = await rpc.getAccountInfo(programId, { encoding: "base64" }).send();
  if (!program.value?.executable) {
    throw new Error(`program ${programId} is not deployed on ${env.SOLANA_RPC_URL}`);
  }

  const configKey = await configAddress(programId);
  const [configData] = await fetchAccountData(rpc, [configKey]);
  const existing: ConfigAccount | null = configData ? decodeConfigAccount(configData) : null;
  if (existing && existing.resolver !== resolver.address) {
    say(
      `# warning: Config.resolver is ${existing.resolver}, not this RESOLVER_KEYPAIR (${resolver.address})`,
    );
  }

  // 1. The USDC mint: the one in Config if it exists, else the resolver-derived address.
  const usdcMint: Address = existing?.usdcMint ?? (await testUsdcMintAddress(resolver.address));
  const [mintData] = await fetchAccountData(rpc, [usdcMint]);
  if (mintData) {
    say(`# usdc mint exists`);
  } else {
    const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(MINT_ACCOUNT_SIZE)).send();
    await sendInstructions(
      rpc,
      admin,
      await createTestUsdcInstructions({
        payer: admin,
        mintAuthority: resolver,
        rentLamports: rent,
      }),
    );
    say(`# usdc mint created`);
  }

  // 2. The treasury, topped up when below half the target.
  const treasury = existing?.treasury ?? (await associatedTokenAddress(resolver.address, usdcMint));
  const [treasuryData] = await fetchAccountData(rpc, [treasury]);
  const balance = treasuryData ? tokenAccountAmount(treasuryData) : 0n;
  const target = toMicro(config.chain.treasuryFundUsdc);
  if (treasuryData && balance >= target / 2n) {
    say(`# treasury holds ${fromUsdc(balance)} USDC, no top-up`);
  } else {
    await sendInstructions(
      rpc,
      admin,
      await mintUsdcInstructions({
        payer: admin,
        mintAuthority: resolver,
        mint: usdcMint,
        owner: resolver.address,
        amount: target - balance,
      }),
    );
    say(`# treasury topped up from ${fromUsdc(balance)} to ${fromUsdc(target)} USDC`);
  }

  // 3. The config.
  if (existing) {
    say(`# config exists (fee ${existing.feeBps} bps, challenge ${existing.challengePeriodSec} s)`);
  } else {
    await sendInstructions(rpc, admin, [
      await initConfigInstruction({
        admin,
        usdcMint,
        treasury,
        programId,
        args: {
          resolver: resolver.address,
          feeBps: config.pricing.tradeFeeBps,
          challengePeriodSec: config.settle.challengePeriodSec,
          maxTradeAmount: toMicro(config.pricing.maxTradeUsdc),
          resolveTimeoutSec: config.chain.resolveTimeoutSec,
          reviewTimeoutSec: config.chain.reviewTimeoutSec,
        },
      }),
    ]);
    say(`# config created`);
  }

  say("");
  say("# Paste into .env:");
  say(`HOLYFAKE_PROGRAM_ID=${programId}`);
  say(`USDC_MINT=${usdcMint}`);
  say("");
  say(`# config    ${configKey}`);
  say(`# treasury  ${treasury}`);
  say(`# fee vault ${await feeVaultAddress(programId)}`);
  say(`# admin     ${admin.address}`);
  say(`# resolver  ${resolver.address}`);
}

try {
  await main();
} catch (error) {
  if (error instanceof EnvError) console.error(error.message);
  else console.error(`setup failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
