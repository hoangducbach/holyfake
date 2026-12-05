import { describe, expect, it } from "vitest";
import {
  apiEnvSchema,
  chainWrites,
  EnvError,
  parseEnv,
  resolverEnvSchema,
  setupEnvSchema,
} from "./env";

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

  it("lets the api run without a CoinGecko key: empty means absent", () => {
    expect(parseEnv(apiEnvSchema, { ...valid, COINGECKO_API_KEY: "" }).COINGECKO_API_KEY).toBe(
      undefined,
    );
    expect(parseEnv(apiEnvSchema, valid).COINGECKO_API_KEY).toBe("test-key");
  });

  it("rejects a port that is not a number", () => {
    expect(() => parseEnv(apiEnvSchema, { ...valid, API_PORT: "abc" })).toThrow(/API_PORT/);
  });
});

// A syntactically valid keypair array; never a real key.
const KEYPAIR = `[${Array.from({ length: 64 }, (_, i) => i).join(",")}]`;
const PROGRAM = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW";

describe("Solana variables", () => {
  it("leave chain writes off, naming what is missing, when the key or program id is empty", () => {
    const env = parseEnv(resolverEnvSchema, {
      ...valid,
      SOLANA_RPC_URL: "",
      RESOLVER_KEYPAIR: "",
      HOLYFAKE_PROGRAM_ID: "",
      USDC_MINT: "",
    });
    expect(env.SOLANA_RPC_URL).toBe("https://api.devnet.solana.com");
    expect(chainWrites(env)).toEqual({
      enabled: false,
      missing: ["RESOLVER_KEYPAIR", "HOLYFAKE_PROGRAM_ID"],
    });
  });

  it("turn chain writes on when both are set", () => {
    const env = parseEnv(resolverEnvSchema, {
      ...valid,
      SOLANA_RPC_URL: "http://host.docker.internal:8899",
      RESOLVER_KEYPAIR: KEYPAIR,
      HOLYFAKE_PROGRAM_ID: PROGRAM,
    });
    expect(chainWrites(env)).toEqual({
      enabled: true,
      rpcUrl: "http://host.docker.internal:8899",
      programId: PROGRAM,
      resolverKeypair: KEYPAIR,
    });
  });

  it("reject a malformed keypair by name only, never echoing its value", () => {
    const secretish = "[1,2,3]";
    try {
      parseEnv(apiEnvSchema, { ...valid, RESOLVER_KEYPAIR: secretish });
      expect.unreachable();
    } catch (error) {
      expect((error as EnvError).variables).toEqual(["RESOLVER_KEYPAIR"]);
      expect((error as Error).message).not.toContain(secretish);
    }
  });

  it("reject a program id that is not a base58 address", () => {
    expect(() => parseEnv(apiEnvSchema, { ...valid, HOLYFAKE_PROGRAM_ID: "0xabc" })).toThrow(
      /HOLYFAKE_PROGRAM_ID/,
    );
  });

  it("require both keypairs and the RPC URL for the setup script", () => {
    expect(() => parseEnv(setupEnvSchema, { SOLANA_RPC_URL: "http://localhost:8899" })).toThrow(
      /ADMIN_KEYPAIR, RESOLVER_KEYPAIR/,
    );
    const env = parseEnv(setupEnvSchema, {
      SOLANA_RPC_URL: "http://localhost:8899",
      ADMIN_KEYPAIR: KEYPAIR,
      RESOLVER_KEYPAIR: KEYPAIR,
    });
    expect(env.HOLYFAKE_PROGRAM_ID).toBe(PROGRAM);
  });
});
