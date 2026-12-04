import { describe, expect, it } from "vitest";
import { backoffDelayMs, isRateLimited, withBackoff } from "./rpc-backoff";

const rateLimited = () =>
  Object.assign(new Error("HTTP error (429)"), { context: { __code: 8100002, statusCode: 429 } });

describe("isRateLimited", () => {
  it("is true only for an HTTP 429 from the RPC", () => {
    expect(isRateLimited(rateLimited())).toBe(true);
    expect(
      isRateLimited(
        Object.assign(new Error("x"), { context: { __code: 8100002, statusCode: 500 } }),
      ),
    ).toBe(false);
    expect(isRateLimited(new Error("x"))).toBe(false);
  });
});

describe("backoffDelayMs", () => {
  it("doubles from 1 s and adds up to a quarter of jitter", () => {
    expect(backoffDelayMs(0, () => 0)).toBe(1_000);
    expect(backoffDelayMs(2, () => 0)).toBe(4_000);
    expect(backoffDelayMs(2, () => 0.999)).toBeLessThan(5_000);
  });
});

describe("withBackoff", () => {
  it("retries a rate-limited call and returns the answer", async () => {
    let calls = 0;
    const waits: number[] = [];
    const transport = withBackoff(
      async () => {
        calls++;
        if (calls < 3) throw rateLimited();
        return "ok";
      },
      { sleep: async (ms) => void waits.push(ms), random: () => 0 },
    );
    await expect(transport({ payload: {} })).resolves.toBe("ok");
    expect(waits).toEqual([1_000, 2_000]);
  });

  it("gives up after the last retry and does not retry other errors", async () => {
    let calls = 0;
    const always = withBackoff(
      async () => {
        calls++;
        throw rateLimited();
      },
      { sleep: async () => {}, retries: 2 },
    );
    await expect(always({ payload: {} })).rejects.toThrow("429");
    expect(calls).toBe(3);

    let other = 0;
    const broken = withBackoff(
      async () => {
        other++;
        throw new Error("boom");
      },
      { sleep: async () => {} },
    );
    await expect(broken({ payload: {} })).rejects.toThrow("boom");
    expect(other).toBe(1);
  });
});
