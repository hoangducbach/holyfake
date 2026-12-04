import { createLimitedRpc, signerFromKeypairJson, toMicro } from "@holyfake/client";
import { chainWrites, config, EnvError, parseEnv, resolverEnvSchema } from "@holyfake/config";
import { createDb, migrateDatabase } from "@holyfake/db";
import { address } from "@solana/kit";
import { Cron } from "croner";
import { CANDLE_JOB_EVERY_SEC, runCandles } from "./candles";
import { createSolanaGateway } from "./chain";
import { type ChainSyncSummary, openMarketOnChain, runChainSync } from "./chain-sync";
import { createCoinGeckoSource, isAuthError } from "./coingecko";
import { type ChainOpener, runDiscover } from "./discover";
import { createPgStore } from "./pg-store";
import { runPrices } from "./prices";
import { retry } from "./retry";
import { runSettle } from "./settle-job";
import type { Logger } from "./types";

const log: Logger = {
  info: (msg, fields) => write("info", msg, fields),
  error: (msg, fields) => write("error", msg, fields),
};

function write(level: "info" | "error", msg: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  (level === "error" ? console.error : console.log)(line);
}

function loadEnv() {
  try {
    return parseEnv(resolverEnvSchema, process.env);
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error));

const env = loadEnv();
const { sql, db } = createDb(env.DATABASE_URL, { max: 3 });

try {
  await retry(
    async () => {
      await sql`select 1`;
      await migrateDatabase(env.DATABASE_URL);
    },
    {
      attempts: 10,
      delayMs: 2000,
      onRetry: (attempt, error) =>
        log.info("database not ready, retrying", { attempt, error: describeError(error) }),
    },
  );
} catch (error) {
  log.error("database unreachable", { error: describeError(error) });
  await sql.end({ timeout: 1 });
  process.exit(1);
}

const source = createCoinGeckoSource(env.COINGECKO_API_KEY);
const store = createPgStore(db);
const now = () => Math.floor(Date.now() / 1000);
const crons: Cron[] = [];
let halted = false;

/**
 * Chain writes need RESOLVER_KEYPAIR and HOLYFAKE_PROGRAM_ID. Without them the resolver runs as
 * before, database only. Concurrent sync requests share one running pass.
 */
interface Chain {
  sync: () => Promise<ChainSyncSummary>;
  opener: ChainOpener;
  /** The resolver wallet's lamports, to report what a pass of creates cost. */
  balance: () => Promise<bigint>;
}

async function chainSetup(): Promise<Chain | null> {
  const writes = chainWrites(env);
  if (!writes.enabled) {
    log.info("chain writes are off", { missing: writes.missing });
    return null;
  }
  try {
    const resolver = await signerFromKeypairJson(writes.resolverKeypair);
    // One limiter for every RPC request of this process: reads, sends and status polls.
    const rpc = createLimitedRpc(writes.rpcUrl, config.chain.rpc, (retry) =>
      log.info("rpc retry", retry),
    );
    const gateway = createSolanaGateway({
      rpc,
      programId: address(writes.programId),
      resolver,
      liquidityB: toMicro(config.pricing.lmsrLiquidityUsdc),
      treasuryTarget: toMicro(config.chain.treasuryFundUsdc),
    });
    log.info("chain writes are on", {
      rpcHost: new URL(writes.rpcUrl).host,
      programId: writes.programId,
      resolver: resolver.address,
      rpcLimits: config.chain.rpc,
    });
    let running: Promise<ChainSyncSummary> | null = null;
    return {
      sync: () => {
        running ??= runChainSync({ chain: gateway, store, now, log }).finally(() => {
          running = null;
        });
        return running;
      },
      opener: {
        open: (market) => openMarketOnChain(gateway, market),
        minCreateWindowSec: config.chain.minCreateWindowSec,
      },
      balance: async () => (await rpc.getBalance(resolver.address).send()).value,
    };
  } catch (error) {
    log.error("chain writes are off", { error: describeError(error) });
    return null;
  }
}
const chain = await chainSetup();
/** Mirrors a job's database decisions onto the chain right away instead of at the next tick. */
const syncAfter = async () => (chain ? { chain: await chain.sync() } : {});

/** Discover, and with chain writes on what its creates cost the resolver wallet. */
async function discoverPass(): Promise<Record<string, unknown>> {
  const before = chain ? await chain.balance() : null;
  const summary = await runDiscover({
    source,
    store,
    now,
    log,
    market: config.market,
    isFatal: isAuthError,
    ...(chain ? { chain: chain.opener } : {}),
  });
  if (!chain || before === null || summary.opened === 0) return { ...summary };
  const spent = before - (await chain.balance());
  return {
    ...summary,
    lamportsSpent: spent.toString(),
    lamportsPerMarket: (spent / BigInt(summary.opened)).toString(),
  };
}
type Job = { name: string; everySec: number; run: () => Promise<Record<string, unknown>> };

const jobs: Job[] = [
  {
    name: "discover",
    everySec: config.polling.trendingMinutes * 60,
    run: async () => {
      // Sync first, so markets that never reached the chain are removed and free their slots.
      const before = chain ? { chainBefore: await chain.sync() } : {};
      return { ...before, ...(await discoverPass()), ...(await syncAfter()) };
    },
  },
  {
    name: "prices",
    everySec: config.polling.priceSeconds,
    run: async () => ({
      ...(await runPrices({
        source,
        store,
        now,
        log,
      })),
    }),
  },
  {
    name: "candles",
    everySec: CANDLE_JOB_EVERY_SEC,
    run: async () => ({ ...(await runCandles({ source, store, now, log, isFatal: isAuthError })) }),
  },
  {
    name: "settle",
    everySec: CANDLE_JOB_EVERY_SEC,
    run: async () => ({
      ...(await runSettle({ store, now, log, rules: config.settle })),
      ...(await syncAfter()),
    }),
  },
  ...(chain
    ? [
        {
          name: "chain",
          everySec: config.chain.syncSeconds,
          run: async () => ({ ...(await chain.sync()) }),
        },
      ]
    : []),
];

/** A job never throws: a failed run is logged and the next tick tries again. */
async function runJob(job: Job): Promise<void> {
  if (halted) return;
  const startedAt = Date.now();
  try {
    const summary = await job.run();
    log.info(`${job.name} done`, {
      job: job.name,
      ms: Date.now() - startedAt,
      ...summary,
      apiRequestsTotal: source.requestCount,
    });
  } catch (error) {
    if (isAuthError(error)) {
      halted = true;
      log.error("CoinGecko rejected the API key (401); stopping all jobs", { job: job.name });
      for (const cron of crons) cron.stop();
      return;
    }
    log.error(`${job.name} failed`, { job: job.name, error: describeError(error) });
  }
}

// Run each job once now so a fresh stack has markets within a minute, then on its interval.
for (const job of jobs) await runJob(job);
for (const job of halted ? [] : jobs) {
  crons.push(
    new Cron(
      "* * * * * *",
      {
        interval: job.everySec,
        startAt: new Date(Date.now() + job.everySec * 1000),
        protect: true,
      },
      () => runJob(job),
    ),
  );
}
log.info("resolver started", {
  trendingMinutes: config.polling.trendingMinutes,
  priceSeconds: config.polling.priceSeconds,
});

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info("shutting down", { signal });
  for (const cron of crons) cron.stop();
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
