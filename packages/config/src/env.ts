import { z } from "zod";

export class EnvError extends Error {
  constructor(readonly variables: string[]) {
    super(`Missing or invalid environment variables: ${variables.join(", ")}`);
    this.name = "EnvError";
  }
}

const required = z.string().min(1);

export const apiEnvSchema = z.object({
  DATABASE_URL: required,
  WEB_ORIGIN: z.url(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
});

export const resolverEnvSchema = z.object({
  DATABASE_URL: required,
  COINGECKO_API_KEY: required,
});

export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const variables = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new EnvError(variables);
}
