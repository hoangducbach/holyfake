import { createLimitedRpc, signerFromKeypairJson } from "@holyfake/client";
import { apiEnvSchema, chainWrites, config, EnvError, parseEnv } from "@holyfake/config";
import { createDb, migrateDatabase } from "@holyfake/db";
import { serve } from "@hono/node-server";
import { address } from "@solana/kit";
import { createApp, type FaucetMinter } from "./app";
import { createChainReader } from "./chain-reader";
import { createFaucetMinter } from "./faucet-minter";
import { createStreamGate } from "./live-core";
import { createLiveHub } from "./live-hub";
import { wsConnect } from "./live-upstream";
import { createPgMarketRepo } from "./pg-markets";
import { createPgTradeStore } from "./pg-trades";
import { createTradeScanner } from "./trade-scanner";
import { createTradeHub } from "./trades-hub";

function readEnv() {
  try {
    return parseEnv(apiEnvSchema, process.env);
  } catch (error) {
    if (!(error instanceof EnvError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

const env = readEnv();
const { sql, db } = createDb(env.DATABASE_URL, { max: 5 });

// Both the api and the resolver migrate at start. A shared advisory lock makes that safe, and
// already-applied migrations are skipped. If Postgres is not up yet the process exits and the
// compose restart policy retries.
await migrateDatabase(env.DATABASE_URL);

// Chain reads are on when the program id is set; faucet writes also need the resolver key.
// One limiter and the same 429 retry policy as the resolver, for reads and faucet sends alike.
const rpc = env.HOLYFAKE_PROGRAM_ID
  ? createLimitedRpc(env.SOLANA_RPC_URL, config.chain.rpc, (retry) =>
      console.log(JSON.stringify({ msg: "rpc retry", ...retry })),
    )
  : undefined;
const chain =
  rpc && env.HOLYFAKE_PROGRAM_ID
    ? createChainReader({
        rpc,
        programId: address(env.HOLYFAKE_PROGRAM_ID),
        ttlSec: config.chain.accountCacheSeconds,
      })
    : undefined;

async function startFaucet(): Promise<FaucetMinter | null> {
  const writes = chainWrites(env);
  if (!writes.enabled || !rpc || !chain) return null;
  try {
    const signer = await signerFromKeypairJson(writes.resolverKeypair);
    return createFaucetMinter({
      rpc,
      signer,
      chain,
      amountUsdc: config.faucet.amountUsdc,
      sol: config.faucet.sol,
      resolverMinSol: config.faucet.resolverMinSol,
    });
  } catch (error) {
    // The message never repeats the key.
    console.error(
      JSON.stringify({ msg: "faucet off: resolver key invalid", error: String(error) }),
    );
    return null;
  }
}

const log = (msg: string, fields?: Record<string, unknown>) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), msg, ...fields }));

// Without a key the hub never connects and every live stream serves the polled price.
const liveHub = createLiveHub({
  connect: env.COINGECKO_API_KEY ? wsConnect(env.COINGECKO_API_KEY) : null,
  limits: config.live,
  log,
});

// Trades come from the chain through the shared rate-limited RPC. Without chain reads the routes
// serve what is stored and the streams stay quiet.
const tradeStore = createPgTradeStore(db);
const tradeHub = createTradeHub({
  scan:
    rpc && env.HOLYFAKE_PROGRAM_ID
      ? createTradeScanner({
          rpc,
          programId: address(env.HOLYFAKE_PROGRAM_ID),
          store: tradeStore,
          signaturesPerPoll: config.trades.signaturesPerPoll,
          log,
        })
      : async () => ({ trades: [], backfill: true }),
  pollSeconds: config.trades.pollSeconds,
  refreshSeconds: config.trades.refreshSeconds,
  refreshWaitSeconds: config.trades.refreshWaitSeconds,
  log,
});
if (!env.COINGECKO_API_KEY)
  console.log(JSON.stringify({ msg: "live prices off: no CoinGecko key" }));

const app = createApp({
  chain,
  faucet: await startFaucet(),
  // Unsigned transactions for the Solana Actions routes need a recent blockhash. No key is used.
  latestBlockhash: rpc
    ? async () => (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value
    : undefined,
  checkDb: async () => {
    await sql`select 1`;
  },
  webOrigin: env.WEB_ORIGIN,
  markets: createPgMarketRepo(db),
  live: {
    hub: liveHub,
    gate: createStreamGate({
      maxPerIp: config.live.maxStreamsPerIp,
      maxTotal: config.live.maxStreams,
    }),
    pollSeconds: config.polling.priceSeconds,
    heartbeatSeconds: config.live.heartbeatSeconds,
    maxStreamSeconds: config.live.maxStreamMinutes * 60,
  },
  trades: {
    hub: tradeHub,
    store: tradeStore,
    gate: createStreamGate({
      maxPerIp: config.trades.maxStreamsPerIp,
      maxTotal: config.trades.maxStreams,
    }),
    pageSize: config.trades.pageSize,
    pollSeconds: config.trades.pollSeconds,
    heartbeatSeconds: config.trades.heartbeatSeconds,
    maxStreamSeconds: config.trades.maxStreamMinutes * 60,
  },
});

const server = serve({ fetch: app.fetch, port: env.API_PORT }, ({ port }) => {
  console.log(JSON.stringify({ msg: "api listening", port }));
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    // Ends the open streams, which would otherwise hold server.close open.
    liveHub.close();
    tradeHub.close();
    server.close(() => {
      sql.end().finally(() => process.exit(0));
    });
  });
}
