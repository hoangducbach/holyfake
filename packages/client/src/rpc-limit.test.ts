import { SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, SolanaError } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { createLimiter, retryable, retryDelayMs, withRetry } from "./rpc-limit";

const LIMITS = {
  maxConcurrent: 2,
  minSpacingMs: 250,
  maxRetries: 4,
  baseDelayMs: 500,
  maxDelayMs: 8000,
};

/** A clock whose sleep only moves fake time forward. */
function fakeClock() {
  let t = 0;
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms;
    },
  };
}

const http = (statusCode: number, headers: Record<string, string> = {}) =>
  new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, {
    headers: new Headers(headers),
    message: "Too Many Requests",
    statusCode,
  });

describe("createLimiter", () => {
  it("spaces the starts of calls by minSpacingMs", async () => {
    const clock = fakeClock();
    // One at a time: a fake clock cannot model two sleeps overlapping.
    const limit = createLimiter({ ...LIMITS, maxConcurrent: 1 }, clock);
    const starts: number[] = [];
    await Promise.all([1, 2, 3].map(() => limit(async () => starts.push(clock.now()))));
    expect(starts).toEqual([0, 250, 500]);
  });

  it("never runs more than maxConcurrent calls at once", async () => {
    const limit = createLimiter({ ...LIMITS, maxConcurrent: 1, minSpacingMs: 0 }, fakeClock());
    let running = 0;
    let peak = 0;
    const task = async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 1));
      running--;
    };
    await Promise.all([task, task, task].map((t) => limit(t)));
    expect(peak).toBe(1);
  });

  it("keeps going after a call fails", async () => {
    const limit = createLimiter(LIMITS, fakeClock());
    await expect(limit(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(await limit(async () => 7)).toBe(7);
  });
});

describe("retryable", () => {
  it("retries 429 with its Retry-After, 5xx, and dropped connections", () => {
    expect(retryable(http(429, { "retry-after": "3" }))).toEqual({ retry: true, retryAfterSec: 3 });
    expect(retryable(http(429))).toEqual({ retry: true, retryAfterSec: null });
    expect(retryable(http(503))).toEqual({ retry: true, retryAfterSec: null });
    expect(retryable(new TypeError("fetch failed"))).toEqual({ retry: true, retryAfterSec: null });
    const reset = Object.assign(new Error("socket"), { code: "ECONNRESET" });
    expect(retryable(reset).retry).toBe(true);
  });

  it("does not retry other errors, such as a rejected transaction", () => {
    expect(retryable(http(400)).retry).toBe(false);
    expect(retryable(new Error("Transaction simulation failed")).retry).toBe(false);
  });
});

describe("retryDelayMs", () => {
  it("backs off exponentially with full jitter, capped", () => {
    expect(retryDelayMs(0, LIMITS, null, () => 1)).toBe(500);
    expect(retryDelayMs(3, LIMITS, null, () => 1)).toBe(4000);
    expect(retryDelayMs(10, LIMITS, null, () => 1)).toBe(8000);
    expect(retryDelayMs(3, LIMITS, null, () => 0.5)).toBe(2000);
  });

  it("waits at least what Retry-After asks", () => {
    expect(retryDelayMs(0, LIMITS, 5, () => 0)).toBe(5000);
  });
});

describe("withRetry", () => {
  it("retries a 429 until it succeeds, waiting between attempts", async () => {
    const clock = fakeClock();
    let calls = 0;
    const retries: number[] = [];
    const result = await withRetry(
      async () => {
        calls++;
        if (calls < 3) throw http(429);
        return "ok";
      },
      LIMITS,
      { sleep: clock.sleep, random: () => 1, onRetry: (attempt) => retries.push(attempt) },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(retries).toEqual([1, 2]);
    expect(clock.now()).toBe(500 + 1000);
  });

  it("gives up after maxRetries and throws the last error", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw http(429);
        },
        LIMITS,
        { sleep: fakeClock().sleep },
      ),
    ).rejects.toBeInstanceOf(SolanaError);
    expect(calls).toBe(LIMITS.maxRetries + 1);
  });

  it("does not retry an error that is not transient", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw new Error("custom program error: 0x177f");
        },
        LIMITS,
        { sleep: fakeClock().sleep },
      ),
    ).rejects.toThrow("0x177f");
    expect(calls).toBe(1);
  });
});
