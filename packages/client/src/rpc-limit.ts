/**
 * Rate limiting for a Solana RPC endpoint. Every request of one process goes through one limiter
 * (at most `maxConcurrent` in flight, starts at least `minSpacingMs` apart), and every attempt is
 * retried on HTTP 429, 5xx and dropped connections, with exponential backoff, full jitter and
 * Retry-After honoured. Resending a signed transaction is safe: it has the same signature.
 */
import {
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  isSolanaError,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
} from "@solana/kit";
import type { SolanaRpc } from "./send";

export interface RpcLimits {
  /** Requests in flight at once. */
  maxConcurrent: number;
  /** Least time between the starts of two requests. */
  minSpacingMs: number;
  /** Retries after the first attempt. */
  maxRetries: number;
  /** Backoff of the first retry, doubled each time, capped at `maxDelayMs`, with full jitter. */
  baseDelayMs: number;
  maxDelayMs: number;
}

interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** Runs tasks with bounded concurrency and a minimum spacing between their starts. */
export function createLimiter(
  limits: Pick<RpcLimits, "maxConcurrent" | "minSpacingMs">,
  clock: Clock = realClock,
) {
  let running = 0;
  let nextStart = 0;
  const waiting: (() => void)[] = [];

  const acquire = async () => {
    if (running >= limits.maxConcurrent) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    running++;
    // Reserve a start slot before sleeping, so concurrent callers queue behind each other.
    const start = Math.max(clock.now(), nextStart);
    nextStart = start + limits.minSpacingMs;
    const wait = start - clock.now();
    if (wait > 0) await clock.sleep(wait);
  };

  const release = () => {
    running--;
    waiting.shift()?.();
  };

  return async <T>(task: () => Promise<T>): Promise<T> => {
    await acquire();
    try {
      return await task();
    } finally {
      release();
    }
  };
}

const TRANSIENT_CODES = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "EAI_AGAIN"]);

/** Whether an RPC error is worth retrying, and the server's Retry-After in seconds if it sent one. */
export function retryable(error: unknown): { retry: boolean; retryAfterSec: number | null } {
  if (isSolanaError(error, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) {
    const { statusCode, headers } = error.context;
    const header = headers?.get?.("retry-after");
    const seconds = header === null || header === undefined ? Number.NaN : Number(header);
    const retryAfterSec = Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
    return { retry: statusCode === 429 || statusCode >= 500, retryAfterSec };
  }
  if (error instanceof TypeError && /fetch failed|network/i.test(error.message)) {
    return { retry: true, retryAfterSec: null };
  }
  const code =
    (error as { code?: unknown; cause?: { code?: unknown } } | null)?.code ??
    (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  if (typeof code === "string" && (TRANSIENT_CODES.has(code) || code.startsWith("UND_ERR"))) {
    return { retry: true, retryAfterSec: null };
  }
  return { retry: false, retryAfterSec: null };
}

/** Delay before retry number `attempt + 1`: full jitter over the capped exponential, or Retry-After. */
export function retryDelayMs(
  attempt: number,
  limits: Pick<RpcLimits, "baseDelayMs" | "maxDelayMs">,
  retryAfterSec: number | null,
  random: () => number = Math.random,
): number {
  const ceiling = Math.min(limits.maxDelayMs, limits.baseDelayMs * 2 ** attempt);
  const jittered = Math.round(random() * ceiling);
  return retryAfterSec === null ? jittered : Math.max(retryAfterSec * 1000, jittered);
}

export async function withRetry<T>(
  task: () => Promise<T>,
  limits: RpcLimits,
  options: {
    sleep?: (ms: number) => Promise<void>;
    random?: () => number;
    /** Called before each retry with its number (1-based), the delay and the error. */
    onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
  } = {},
): Promise<T> {
  const sleep = options.sleep ?? realClock.sleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const verdict = retryable(error);
      if (!verdict.retry || attempt >= limits.maxRetries) throw error;
      const delay = retryDelayMs(attempt, limits, verdict.retryAfterSec, options.random);
      options.onRetry?.(attempt + 1, delay, error);
      await sleep(delay);
    }
  }
}

/** A Solana RPC client whose every request goes through one limiter and the retry policy. */
export function createLimitedRpc(
  url: string,
  limits: RpcLimits,
  onRetry?: (info: { method: string; attempt: number; delayMs: number; error: string }) => void,
): SolanaRpc {
  const inner = createDefaultRpcTransport({ url });
  const limit = createLimiter(limits);
  const transport: typeof inner = (config) => {
    const method = (config.payload as { method?: string } | undefined)?.method ?? "?";
    return withRetry(() => limit(() => inner(config)), limits, {
      onRetry: (attempt, delayMs, error) =>
        onRetry?.({
          method,
          attempt,
          delayMs,
          error: error instanceof Error ? error.message : String(error),
        }),
    });
  };
  return createSolanaRpcFromTransport(transport);
}
