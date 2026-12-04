import { Hono } from "hono";
import { cors } from "hono/cors";

export type AppDeps = {
  checkDb: () => Promise<void>;
  webOrigin: string;
};

export function createApp({ checkDb, webOrigin }: AppDeps) {
  const app = new Hono();
  app.use(cors({ origin: webOrigin }));
  app.get("/health", async (c) => {
    try {
      await checkDb();
      return c.json({ status: "ok" });
    } catch {
      return c.json({ status: "unavailable" }, 503);
    }
  });
  return app;
}
