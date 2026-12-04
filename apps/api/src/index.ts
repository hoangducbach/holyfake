import { apiEnvSchema, EnvError, parseEnv } from "@holyfake/config";
import { serve } from "@hono/node-server";
import postgres from "postgres";
import { createApp } from "./app";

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
const sql = postgres(env.DATABASE_URL, { max: 5, connect_timeout: 5 });
const app = createApp({
  checkDb: async () => {
    await sql`select 1`;
  },
  webOrigin: env.WEB_ORIGIN,
});

const server = serve({ fetch: app.fetch, port: env.API_PORT }, ({ port }) => {
  console.log(JSON.stringify({ msg: "api listening", port }));
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    server.close(() => {
      sql.end().finally(() => process.exit(0));
    });
  });
}
