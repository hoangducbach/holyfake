import { describe, expect, it } from "vitest";
import { createApp } from "./app";

const webOrigin = "http://localhost:3000";

describe("GET /health", () => {
  it("answers ok when the database answers", async () => {
    const app = createApp({ checkDb: async () => {}, webOrigin });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("answers 503 if the database does not answer", async () => {
    const app = createApp({
      checkDb: async () => {
        throw new Error("connection refused");
      },
      webOrigin,
    });
    const res = await app.request("/health");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable" });
  });

  it("allows the web origin and no other", async () => {
    const app = createApp({ checkDb: async () => {}, webOrigin });
    const ok = await app.request("/health", { headers: { Origin: webOrigin } });
    expect(ok.headers.get("access-control-allow-origin")).toBe(webOrigin);
    const other = await app.request("/health", { headers: { Origin: "http://evil.test" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});
