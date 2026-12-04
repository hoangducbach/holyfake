import { config, EnvError, parseEnv, resolverEnvSchema } from "@holyfake/config";
import { createDb, migrateDatabase } from "@holyfake/db";
import { Cron } from "croner";
import { CANDLE_JOB_EVERY_SEC, runCandles } from "./candles";
import { noopChainGateway } from "./chain";
import { createCoinGeckoSource, isAuthError } from "./coingecko";
import { runDiscover } from "./discover";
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

type Job = { name: string; everySec: number; run: () => Promise<Record<string, unknown>> };

const jobs: Job[] = [
  {
    name: "discover",
    everySec: config.polling.trendingMinutes * 60,
    run: async () => ({
      ...(await runDiscover({
        source,
        store,
        chain: noopChainGateway,
        now,
        log,
        market: config.market,
        isFatal: isAuthError,
      })),
    }),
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
      ...(await runSettle({ store, chain: noopChainGateway, now, log, rules: config.settle })),
    }),
  },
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
