import { z } from "zod";

export class EnvError extends Error {
  constructor(readonly variables: string[]) {
    super(`Missing or invalid environment variables: ${variables.join(", ")}`);
    this.name = "EnvError";
  }
}

const required = z.string().min(1);

/** compose passes an unset variable as "" (`${VAR:-}`); treat that as absent. */
const emptyAsUndefined = (value: unknown) => (value === "" ? undefined : value);
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyAsUndefined, schema.optional());

/** A base58 Solana address. */
const solanaAddress = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
/** A keypair file's content: a JSON array of 64 bytes. Checked by shape; the value is never echoed. */
const keypairJson = z.string().regex(/^\[\s*\d{1,3}(\s*,\s*\d{1,3}){63}\s*\]$/);

export const DEVNET_RPC_URL = "https://api.devnet.solana.com";
/** The program id in programs/idl/holyfake.json. */
export const DEFAULT_PROGRAM_ID = "2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW";

/** Solana variables shared by the api and the resolver. Every one may be empty. */
const chainVariables = {
  SOLANA_RPC_URL: z.preprocess(emptyAsUndefined, z.url().default(DEVNET_RPC_URL)),
  HOLYFAKE_PROGRAM_ID: optional(solanaAddress),
  RESOLVER_KEYPAIR: optional(keypairJson),
  /** Informational: the services read the mint from the on-chain Config. */
  USDC_MINT: optional(solanaAddress),
};

export const apiEnvSchema = z.object({
  DATABASE_URL: required,
  WEB_ORIGIN: z.url(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  /** Live prices over the CoinGecko WebSocket. Empty: the live stream serves polled prices only. */
  COINGECKO_API_KEY: optional(required),
  ...chainVariables,
});

export const resolverEnvSchema = z.object({
  DATABASE_URL: required,
  COINGECKO_API_KEY: required,
  ...chainVariables,
});

/** The one-time setup script (apps/resolver/src/setup.ts). */
export const setupEnvSchema = z.object({
  SOLANA_RPC_URL: z.url(),
  ADMIN_KEYPAIR: keypairJson,
  RESOLVER_KEYPAIR: keypairJson,
  HOLYFAKE_PROGRAM_ID: z.preprocess(emptyAsUndefined, solanaAddress.default(DEFAULT_PROGRAM_ID)),
});

type ChainVariables = {
  SOLANA_RPC_URL: string;
  HOLYFAKE_PROGRAM_ID?: string | undefined;
  RESOLVER_KEYPAIR?: string | undefined;
};

/** Whether this process may send transactions with the resolver key. */
export type ChainWrites =
  | { enabled: true; rpcUrl: string; programId: string; resolverKeypair: string }
  | { enabled: false; missing: ("RESOLVER_KEYPAIR" | "HOLYFAKE_PROGRAM_ID")[] };

export function chainWrites(env: ChainVariables): ChainWrites {
  const { RESOLVER_KEYPAIR: resolverKeypair, HOLYFAKE_PROGRAM_ID: programId } = env;
  if (resolverKeypair === undefined || programId === undefined) {
    const missing: ("RESOLVER_KEYPAIR" | "HOLYFAKE_PROGRAM_ID")[] = [];
    if (resolverKeypair === undefined) missing.push("RESOLVER_KEYPAIR");
    if (programId === undefined) missing.push("HOLYFAKE_PROGRAM_ID");
    return { enabled: false, missing };
  }
  return { enabled: true, rpcUrl: env.SOLANA_RPC_URL, programId, resolverKeypair };
}

export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const variables = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new EnvError(variables);
}
