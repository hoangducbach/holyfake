import { config, EnvError, parseEnv, resolverEnvSchema } from "@holyfake/config";
import { Cron } from "croner";
import postgres from "postgres";
import { retry } from "./retry";

function log(level: "info" | "error", msg: string, fields: Record<string, unknown> = {}): void {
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

const env = loadEnv();
const sql = postgres(env.DATABASE_URL, { max: 2 });

try {
  await retry(() => sql`select 1`, {
    attempts: 10,
    delayMs: 2000,
    onRetry: (attempt, error) =>
      log("info", "database not ready, retrying", {
        attempt,
        error: error instanceof Error ? error.message : String(error),
      }),
  });
} catch (error) {
  log("error", "database unreachable", {
    error: error instanceof Error ? error.message : String(error),
  });
  await sql.end({ timeout: 1 });
  process.exit(1);
}

const job = new Cron(
  "* * * * * *",
  { interval: config.polling.priceSeconds, protect: true },
  () => {
    log("info", "heartbeat", { job: "price-poll" });
  },
);
log("info", "resolver started", { priceSeconds: config.polling.priceSeconds });

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log("info", "shutting down", { signal });
  job.stop();
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
