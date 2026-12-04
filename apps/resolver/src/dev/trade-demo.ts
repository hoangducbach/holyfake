/**
 * Local-network evidence for the user flows. Sends buy, sell, mint set, merge set and buy Pumped
 * through @holyfake/client's builders with a throwaway user key, and checks every balance change
 * against the client's quote: user USDC, vault, fee vault, outcome tokens and q.
 *
 * Env: SOLANA_RPC_URL, HOLYFAKE_PROGRAM_ID, RESOLVER_KEYPAIR (creates a market, mints test USDC),
 * LOCAL_USER_KEYPAIR. MARKET=<address> trades on an existing market instead of creating one.
 * VECTORS=<path> also runs a seeded random sequence and writes every trade as a test vector.
 * Never run against devnet with real keys: it is for throwaway local keys.
 */
import { writeFileSync } from "node:fs";
import {
  associatedTokenAddress,
  buyInstructions,
  buyPumpedInstructions,
  COMPUTE_UNITS,
  configAddress,
  createMarketInstruction,
  decodeConfigAccount,
  decodeMarketAccount,
  feeVaultAddress,
  fetchAccountData,
  fromUsdc,
  type LmsrState,
  marketAddresses,
  maxCostWithSlippage,
  mergeSetInstructions,
  minReturnWithSlippage,
  mintSetInstructions,
  mintUsdcInstructions,
  type OutcomeIndex,
  quoteBuy,
  quoteBuyPumped,
  quoteSell,
  type SolanaRpc,
  sellInstructions,
  sendInstructions,
  signerFromKeypairJson,
  tokenAccountAmount,
  toMicro,
} from "@holyfake/client";
import { config } from "@holyfake/config";
import {
  type Address,
  address,
  createSolanaRpc,
  type Instruction,
  type KeyPairSigner,
  type Signature,
} from "@solana/kit";

const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const rpc: SolanaRpc = createSolanaRpc(need("SOLANA_RPC_URL"));
const programId = address(need("HOLYFAKE_PROGRAM_ID"));
const resolver = await signerFromKeypairJson(need("RESOLVER_KEYPAIR"));
const user = await signerFromKeypairJson(need("LOCAL_USER_KEYPAIR"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SLIPPAGE_BPS = 50;

const [configData] = await fetchAccountData(rpc, [await configAddress(programId)]);
if (!configData) throw new Error("config missing: run src/setup.ts first");
const cfg = decodeConfigAccount(configData);

async function chainNow(): Promise<number> {
  const slot = await rpc.getSlot({ commitment: "confirmed" }).send();
  return Number(await rpc.getBlockTime(slot).send());
}

async function computeUnits(signature: Signature): Promise<number> {
  for (let i = 0; i < 20; i++) {
    const tx = await rpc
      .getTransaction(signature, {
        commitment: "confirmed",
        encoding: "json",
        maxSupportedTransactionVersion: 0,
      })
      .send();
    if (tx?.meta?.computeUnitsConsumed !== undefined) return Number(tx.meta.computeUnitsConsumed);
    await sleep(300);
  }
  return -1;
}

async function send(payer: KeyPairSigner, ixs: Instruction[]) {
  const signature = await sendInstructions(rpc, payer, ixs);
  return { signature, cu: await computeUnits(signature) };
}

/** A market open for trading: the one in MARKET, or a fresh 2-hour market created now. */
async function tradingMarket(): Promise<Address> {
  if (process.env.MARKET) return address(process.env.MARKET);
  const openTs = (await chainNow()) + 3;
  const { instruction, addresses } = await createMarketInstruction({
    resolver,
    usdcMint: cfg.usdcMint,
    treasury: cfg.treasury,
    programId,
    params: {
      tokenMint: address("So11111111111111111111111111111111111111112"),
      referencePool: address("58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2"),
      openTs,
      kBps: 7,
      durationSec: 7200,
      p0: 100n * 10n ** 18n,
      k: 125n * 10n ** 18n,
      b: toMicro(config.pricing.lmsrLiquidityUsdc),
      openProofHash: new Uint8Array(32),
    },
  });
  await sendInstructions(rpc, resolver, [instruction]);
  while ((await chainNow()) < openTs) await sleep(500);
  return addresses.market;
}

const market = await tradingMarket();
const m = await marketAddresses(market, programId);
const feeVault = await feeVaultAddress(programId);
const userUsdc = await associatedTokenAddress(user.address, cfg.usdcMint);
const userOutcome = await Promise.all(
  m.mints.map((mint) => associatedTokenAddress(user.address, mint)),
);

interface Snapshot {
  usdc: bigint;
  vault: bigint;
  fees: bigint;
  tokens: [bigint, bigint, bigint];
  state: LmsrState;
}

async function snapshot(): Promise<Snapshot> {
  const [marketData, usdc, vault, fees, miss, hold, fake] = await fetchAccountData(rpc, [
    market,
    userUsdc,
    m.vault,
    feeVault,
    ...(userOutcome as [Address, Address, Address]),
  ]);
  if (!marketData) throw new Error(`no market at ${market}`);
  const decoded = decodeMarketAccount(market, marketData);
  const amount = (d: Uint8Array | null | undefined) => (d ? tokenAccountAmount(d) : 0n);
  return {
    usdc: amount(usdc),
    vault: amount(vault),
    fees: amount(fees),
    tokens: [amount(miss), amount(hold), amount(fake)],
    state: { q: decoded.q, b: decoded.b, feeBps: cfg.feeBps },
  };
}

// Fund the user with test USDC if needed.
const start = await snapshot();
if (start.usdc < toMicro(500)) {
  await sendInstructions(
    rpc,
    resolver,
    await mintUsdcInstructions({
      payer: resolver,
      mintAuthority: resolver,
      mint: cfg.usdcMint,
      owner: user.address,
      amount: toMicro(1000),
    }),
  );
}

const rows: string[] = [];
let mismatches = 0;
function check(label: string, cu: number, limit: number, pairs: [string, bigint, bigint][]) {
  const bad = pairs.filter(([, got, want]) => got !== want);
  mismatches += bad.length;
  const detail = pairs.map(([k, got]) => `${k} ${got >= 0n ? "+" : ""}${fromUsdc(got)}`).join(", ");
  rows.push(
    `${bad.length === 0 ? "OK  " : "FAIL"} ${label.padEnd(26)} CU ${String(cu).padStart(6)} / ${limit}  ${detail}` +
      (bad.length
        ? `  MISMATCH ${bad.map(([k, g, w]) => `${k}: got ${g} want ${w}`).join("; ")}`
        : ""),
  );
}

const vectors: string[] = [];
const limitOf = (ixs: Instruction[]) => {
  const data = ixs[0]?.data;
  return data ? Number(new DataView(data.buffer, data.byteOffset).getUint32(1, true)) : 0;
};

async function buy(outcome: OutcomeIndex, amount: bigint, label = `buy ${amount} of ${outcome}`) {
  const before = await snapshot();
  const quote = quoteBuy(before.state, outcome, amount);
  const ixs = await buyInstructions({
    user,
    market,
    usdcMint: cfg.usdcMint,
    programId,
    outcome,
    amount,
    maxCost: maxCostWithSlippage(quote.total, SLIPPAGE_BPS),
  });
  const { cu } = await send(user, ixs);
  const after = await snapshot();
  check(label, cu, limitOf(ixs), [
    ["user usdc", after.usdc - before.usdc, -quote.total],
    ["vault", after.vault - before.vault, quote.cost],
    ["fees", after.fees - before.fees, quote.fee],
    ["tokens", after.tokens[outcome] - before.tokens[outcome], amount],
    ["q", after.state.q[outcome] ?? 0n, quote.q[outcome]],
  ]);
  vectors.push(
    `  { kind: "buy", q: [${before.state.q.map((x) => `${x}n`).join(", ")}], b: ${before.state.b}n, feeBps: ${cfg.feeBps}, outcome: ${outcome}, amount: ${amount}n, usdc: ${after.vault - before.vault}n, fee: ${after.fees - before.fees}n },`,
  );
}

async function sell(outcome: OutcomeIndex, amount: bigint, label = `sell ${amount} of ${outcome}`) {
  const before = await snapshot();
  const quote = quoteSell(before.state, outcome, amount);
  if (quote.net <= 0n) return;
  const ixs = await sellInstructions({
    user,
    market,
    usdcMint: cfg.usdcMint,
    programId,
    outcome,
    amount,
    minReturn: minReturnWithSlippage(quote.net, SLIPPAGE_BPS),
  });
  const { cu } = await send(user, ixs);
  const after = await snapshot();
  check(label, cu, limitOf(ixs), [
    ["user usdc", after.usdc - before.usdc, quote.net],
    ["vault", after.vault - before.vault, -quote.gross],
    ["fees", after.fees - before.fees, quote.fee],
    ["tokens", after.tokens[outcome] - before.tokens[outcome], -amount],
  ]);
  vectors.push(
    `  { kind: "sell", q: [${before.state.q.map((x) => `${x}n`).join(", ")}], b: ${before.state.b}n, feeBps: ${cfg.feeBps}, outcome: ${outcome}, amount: ${amount}n, usdc: ${after.usdc - before.usdc}n, fee: ${after.fees - before.fees}n },`,
  );
}

async function set(kind: "mint" | "merge", amount: bigint) {
  const before = await snapshot();
  const build = kind === "mint" ? mintSetInstructions : mergeSetInstructions;
  const ixs = await build({ user, market, usdcMint: cfg.usdcMint, programId, amount });
  const { cu } = await send(user, ixs);
  const after = await snapshot();
  const sign = kind === "mint" ? 1n : -1n;
  check(`${kind} set ${amount}`, cu, limitOf(ixs), [
    ["user usdc", after.usdc - before.usdc, -sign * amount],
    ["vault", after.vault - before.vault, sign * amount],
    ["miss", after.tokens[0] - before.tokens[0], sign * amount],
    ["hold", after.tokens[1] - before.tokens[1], sign * amount],
    ["fake", after.tokens[2] - before.tokens[2], sign * amount],
  ]);
}

async function pumped(amount: bigint) {
  const before = await snapshot();
  const quote = quoteBuyPumped(before.state, amount);
  const ixs = await buyPumpedInstructions({
    user,
    market,
    usdcMint: cfg.usdcMint,
    programId,
    amount,
    maxCostHold: maxCostWithSlippage(quote.hold.total, SLIPPAGE_BPS),
    maxCostFake: maxCostWithSlippage(quote.fake.total, SLIPPAGE_BPS),
  });
  const { cu } = await send(user, ixs);
  const after = await snapshot();
  check(`buy Pumped ${amount}`, cu, limitOf(ixs), [
    ["user usdc", after.usdc - before.usdc, -quote.total],
    ["vault", after.vault - before.vault, quote.hold.cost + quote.fake.cost],
    ["fees", after.fees - before.fees, quote.hold.fee + quote.fake.fee],
    ["hold", after.tokens[1] - before.tokens[1], amount],
    ["fake", after.tokens[2] - before.tokens[2], amount],
  ]);
}

console.log(`market ${market}`);
console.log(`mints  ${m.mints.join(" ")}`);
console.log(`budget per part ${JSON.stringify(COMPUTE_UNITS)}`);
await buy(1, toMicro(10), "buy 10 HOLD");
await sell(1, toMicro(4), "sell 4 HOLD");
await set("mint", toMicro(5));
await set("merge", toMicro(3));
await pumped(toMicro(2));

const vectorsPath = process.env.VECTORS;
if (vectorsPath) {
  // Seeded random sequence (LCG) over all outcomes, sizes from 1 micro-token to 60 tokens.
  let seed = 20261204n;
  const next = () => {
    seed = (seed * 6364136223846793005n + 1442695040888963407n) % 2n ** 64n;
    return seed >> 33n;
  };
  for (let i = 0; i < 24; i++) {
    const outcome = Number(next() % 3n) as OutcomeIndex;
    const amount = i % 6 === 0 ? 1n + (next() % 1000n) : 1n + (next() % toMicro(60));
    const snap = await snapshot();
    if (next() % 3n === 0n && snap.tokens[outcome] > 0n) {
      await sell(outcome, amount > snap.tokens[outcome] ? snap.tokens[outcome] : amount);
    } else {
      await buy(outcome, amount);
    }
  }
}

for (const row of rows) console.log(row);
const end = await snapshot();
console.log(`q after ${end.state.q.join(", ")}; user USDC ${fromUsdc(end.usdc)}`);
if (vectorsPath) {
  const header = (await import("node:fs"))
    .readFileSync(vectorsPath, "utf8")
    .split("export const ONCHAIN_VECTORS")[0];
  writeFileSync(
    vectorsPath,
    `${header}export const ONCHAIN_VECTORS: OnchainVector[] = [\n${vectors.join("\n")}\n];\n`,
  );
  console.log(`wrote ${vectors.length} vectors to ${vectorsPath}`);
}
console.log(mismatches === 0 ? "all balances match the quotes" : `${mismatches} MISMATCHES`);
process.exit(mismatches === 0 ? 0 : 1);
