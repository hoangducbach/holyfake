/** kit's SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR. */
const HTTP_ERROR = 8100002;

export function isRateLimited(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("context" in error)) return false;
  const context = (error as { context: unknown }).context;
  if (typeof context !== "object" || context === null) return false;
  const { __code, statusCode } = context as { __code?: unknown; statusCode?: unknown };
  return __code === HTTP_ERROR && statusCode === 429;
}

/** 1 s, 2 s, 4 s… plus up to 25% jitter, so many tabs do not retry in step. */
export function backoffDelayMs(attempt: number, random: () => number = Math.random): number {
  const base = 1_000 * 2 ** attempt;
  return Math.floor(base + base * 0.25 * random());
}

type Transport<C> = (config: C) => Promise<unknown>;

/**
 * Wraps an RPC transport so a 429 from the public devnet RPC waits and retries instead of failing
 * the read. Any other error passes through at once.
 */
export function withBackoff<C>(
  transport: Transport<C>,
  options: { retries?: number; sleep?: (ms: number) => Promise<void>; random?: () => number } = {},
) {
  const retries = options.retries ?? 3;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  return async <T>(config: C): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return (await transport(config)) as T;
      } catch (error) {
        if (attempt >= retries || !isRateLimited(error)) throw error;
        await sleep(backoffDelayMs(attempt, options.random));
      }
    }
  };
}
