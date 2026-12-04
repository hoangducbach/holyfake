import { describe, expect, it } from "vitest";
import { createIpLimiter } from "./ip-limiter";

describe("createIpLimiter", () => {
  it("lets perMinute requests through per IP and then says how long to wait", () => {
    let t = 1_000;
    const limiter = createIpLimiter({ perMinute: 2, now: () => t });
    expect(limiter.acquire("1.1.1.1")).toEqual({ ok: true });
    t += 10;
    expect(limiter.acquire("1.1.1.1")).toEqual({ ok: true });
    t += 10;
    expect(limiter.acquire("1.1.1.1")).toEqual({ ok: false, retryAfterSec: 40 });
  });

  it("counts each IP on its own", () => {
    const limiter = createIpLimiter({ perMinute: 1, now: () => 5 });
    expect(limiter.acquire("1.1.1.1").ok).toBe(true);
    expect(limiter.acquire("2.2.2.2").ok).toBe(true);
    expect(limiter.acquire("1.1.1.1").ok).toBe(false);
  });

  it("forgets requests after a minute", () => {
    let t = 0;
    const limiter = createIpLimiter({ perMinute: 1, now: () => t });
    limiter.acquire("1.1.1.1");
    t = 59;
    expect(limiter.acquire("1.1.1.1").ok).toBe(false);
    t = 60;
    expect(limiter.acquire("1.1.1.1")).toEqual({ ok: true });
  });
});
