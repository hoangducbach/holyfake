import { describe, expect, it } from "vitest";
import { apiEnvSchema, EnvError, parseEnv, resolverEnvSchema } from "./env";

const valid = {
  DATABASE_URL: "postgres://u:p@db:5432/holyfake",
  WEB_ORIGIN: "http://localhost:3000",
  COINGECKO_API_KEY: "test-key",
};

describe("parseEnv", () => {
  it("returns typed values and applies the default port", () => {
    const env = parseEnv(apiEnvSchema, valid);
    expect(env.API_PORT).toBe(4000);
    expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
  });

  it("names every missing or empty variable", () => {
    const attempt = () => parseEnv(resolverEnvSchema, { DATABASE_URL: "", COINGECKO_API_KEY: "" });
    expect(attempt).toThrow(EnvError);
    try {
      attempt();
    } catch (error) {
      expect((error as EnvError).variables).toEqual(["DATABASE_URL", "COINGECKO_API_KEY"]);
      expect((error as Error).message).toContain("DATABASE_URL, COINGECKO_API_KEY");
    }
  });

  it("rejects a port that is not a number", () => {
    expect(() => parseEnv(apiEnvSchema, { ...valid, API_PORT: "abc" })).toThrow(/API_PORT/);
  });
});
