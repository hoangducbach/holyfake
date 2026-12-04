/**
 * Local-network evidence for settlement, run inside the local resolver container (it has
 * DATABASE_URL; the throwaway user key comes from .env.local):
 *
 *   docker exec --env-file .env.local holyfake-local-resolver-1 node --import tsx src/dev/settle-demo.ts
 *
 * Adds a 10-minute market to the database for the pool with the densest recent candles, using the
 * P0 evidence of that pool's existing market. The running resolver then does the rest by itself:
 * chain sync creates it on chain, the candle and settle jobs propose it with a proof, chain sync
 * proposes on chain and finalizes after the challenge period. Meanwhile this script mints a
 * complete set for the throwaway user, then checks the on-chain proof hash against the API's and
 * redeems every outcome: the winner pays 1 USDC per token, the others 0.
 */
import {
  associatedTokenAddress,
  configAddress,
  decodeConfigAccount,
  decodeMarketAccount,
  fetchAccountData,
  fromUsdc,
  type MarketAccount,
  mintSetInstructions,
  type OutcomeIndex,
  redeemInstructions,
  sendInstructions,
  signerFromKeypairJson,
  tokenAccountAmount,
  toMicro,
} from "@holyfake/client";
import { levelFromOpenPrice } from "@holyfake/core";
import { createDb, sql } from "@holyfake/db";
import { type Address, address, createSolanaRpc } from "@solana/kit";

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
};
const DURATION = 600;
const K_BPS = 2500;
const API = process.env.API_URL ?? "http://api:4000";
const rpc = createSolanaRpc(env("SOLANA_RPC_URL"));
const programId = address(env("HOLYFAKE_PROGRAM_ID"));
const user = await signerFromKeypairJson(env("LOCAL_USER_KEYPAIR"));
const { db, sql: pg } = createDb(env("DATABASE_URL"), { max: 1 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (msg: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${msg}`);
const nowSec = () => Math.floor(Date.now() / 1000);

const [configData] = await fetchAccountData(rpc, [await configAddress(programId)]);
if (!configData) throw new Error("config missing");
const cfg = decodeConfigAccount(configData);

// 1. A source market: the open market whose pool has the most candles in the last 15 minutes.
const rows = await db.execute(sql`
  select m.token_id, m.reference_pool, m.p0, m.p0_data_hash, t.address as token,
         (select count(*) from pool_candles c
           where c.pool_address = m.reference_pool and c.t >= extract(epoch from now())::bigint - 900) as n
  from markets m join tokens t on t.id = m.token_id
  where m.state = 'open' and m.onchain_address is not null
  order by n desc limit 1`);
const source = rows[0] as
  | {
      token_id: string;
      reference_pool: string;
      p0: string;
      p0_data_hash: string;
      token: string;
      n: string;
    }
  | undefined;
if (!source) throw new Error("no open on-chain market to borrow a pool from");
log(
  `pool ${source.reference_pool} (token ${source.token}), ${source.n} candles in the last 15 min`,
);

// 2. The short market, opening at the second whole minute from now.
const openTs = nowSec() - (nowSec() % 60) + 120;
const k = levelFromOpenPrice(source.p0, K_BPS);
const inserted = await db.execute(sql`
  insert into markets (token_id, reference_pool, p0, k, k_bps, duration_sec, open_ts, close_ts, p0_data_hash)
  values (${source.token_id}, ${source.reference_pool}, ${source.p0}, ${k}, ${K_BPS}, ${DURATION},
          ${openTs}, ${openTs + DURATION}, ${source.p0_data_hash})
  returning id`);
const marketId = (inserted[0] as { id: string }).id;
log(`inserted market ${marketId}: open_ts ${openTs}, close_ts ${openTs + DURATION}, K ${k}`);

async function row() {
  const r = await db.execute(
    sql`select state, onchain_address, outcome from markets where id = ${marketId}`,
  );
  return r[0] as { state: string; onchain_address: string | null; outcome: string | null };
}
async function account(addr: Address): Promise<MarketAccount | null> {
  const [data] = await fetchAccountData(rpc, [addr]);
  return data ? decodeMarketAccount(addr, data) : null;
}

// 3. Wait for chain sync to create it, then for trading to open; mint a complete set.
let onchain: Address | null = null;
while (onchain === null) {
  const r = await row();
  if (r.onchain_address) onchain = address(r.onchain_address);
  else await sleep(2000);
}
log(`resolver created it on chain: ${onchain}`);
while (nowSec() < openTs + 2) await sleep(1000);
const SET = toMicro(2);
await sendInstructions(
  rpc,
  user,
  await mintSetInstructions({
    user,
    market: onchain,
    usdcMint: cfg.usdcMint,
    programId,
    amount: SET,
  }),
);
log(`user minted a set of ${fromUsdc(SET)} (holds every outcome)`);

// 4. Wait for the on-chain proposal; compare its proof hash with the API's.
let proposed: MarketAccount | null = null;
for (;;) {
  const a = await account(onchain);
  if (a && a.state.kind !== "open") {
    proposed = a;
    break;
  }
  await sleep(5000);
}
log(`chain state ${JSON.stringify(proposed.state)} at ${nowSec()}`);
if (proposed.state.kind === "underReview") {
  log("the settle job put the market under review (sparse candles); nothing to redeem");
  process.exit(2);
}
const api = (await (await fetch(`${API}/markets/${marketId}`)).json()) as {
  outcome: string;
  proofSha256: string;
  state: string;
};
log(`API: state ${api.state}, outcome ${api.outcome}, proofSha256 ${api.proofSha256}`);
log(`chain settle_proof_hash ${proposed.settleProofHash}`);
log(proposed.settleProofHash === api.proofSha256 ? "proof hashes MATCH" : "proof hashes DIFFER");

// 5. Wait for the resolver to finalize after the challenge period, then redeem all three.
let finalized: MarketAccount | null = null;
for (;;) {
  const a = await account(onchain);
  if (a?.state.kind === "finalized") {
    finalized = a;
    break;
  }
  await sleep(5000);
}
if (finalized.state.kind !== "finalized") throw new Error("unreachable");
const winner = finalized.state.outcome;
log(`finalized on chain at ${nowSec()}, winner ${["MISS", "HOLD", "FAKE"][winner]}`);

const usdcAccount = await associatedTokenAddress(user.address, cfg.usdcMint);
const usdc = async () => {
  const [d] = await fetchAccountData(rpc, [usdcAccount]);
  return d ? tokenAccountAmount(d) : 0n;
};
for (const outcome of [0, 1, 2] as OutcomeIndex[]) {
  const before = await usdc();
  await sendInstructions(
    rpc,
    user,
    await redeemInstructions({
      user,
      market: onchain,
      usdcMint: cfg.usdcMint,
      programId,
      outcome,
      amount: SET,
    }),
  );
  const paid = (await usdc()) - before;
  log(
    `redeem ${fromUsdc(SET)} ${["MISS", "HOLD", "FAKE"][outcome]}: paid ${fromUsdc(paid)} USDC` +
      (outcome === winner ? " (winner, 1 USDC per token)" : " (loser, 0)"),
  );
}
log(`database row now: ${JSON.stringify(await row())}`);
await pg.end();
