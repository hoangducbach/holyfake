import { describe, expect, it } from "vitest";
import { createFaucetLimiter } from "./faucet-limiter";

function setup(perWalletCooldownSec = 3600, perIpPerHour = 3) {
  const clock = { t: 1_000_000 };
  const limiter = createFaucetLimiter({ perWalletCooldownSec, perIpPerHour, now: () => clock.t });
  return { limiter, clock };
}

describe("faucet limiter", () => {
  it("grants one wallet once per cooldown and says how long to wait", () => {
    const { limiter, clock } = setup();
    expect(limiter.acquire("w1", "1.1.1.1").ok).toBe(true);
    clock.t += 600;
    expect(limiter.acquire("w1", "1.1.1.1")).toEqual({ ok: false, retryAfterSec: 3000 });
    clock.t += 3000;
    expect(limiter.acquire("w1", "1.1.1.1").ok).toBe(true);
  });

  it("allows perIpPerHour grants per IP per hour, then waits for the oldest to age out", () => {
    const { limiter, clock } = setup(10, 3);
    for (const w of ["a", "b", "c"]) {
      expect(limiter.acquire(w, "ip").ok).toBe(true);
      clock.t += 100;
    }
    expect(limiter.acquire("d", "ip")).toEqual({ ok: false, retryAfterSec: 3300 });
    clock.t += 3300;
    expect(limiter.acquire("d", "ip").ok).toBe(true);
  });

  it("counts each IP on its own", () => {
    const { limiter } = setup(10, 1);
    expect(limiter.acquire("a", "ip1").ok).toBe(true);
    expect(limiter.acquire("b", "ip2").ok).toBe(true);
    expect(limiter.acquire("c", "ip1").ok).toBe(false);
  });

  it("does not spend IP quota on a request the wallet cooldown refused", () => {
    const { limiter } = setup(3600, 2);
    expect(limiter.acquire("a", "ip").ok).toBe(true);
    expect(limiter.acquire("a", "ip").ok).toBe(false);
    expect(limiter.acquire("b", "ip").ok).toBe(true);
  });

  it("gives the grant back when the mint failed", () => {
    const { limiter } = setup(3600, 1);
    const grant = limiter.acquire("a", "ip");
    if (!grant.ok) throw new Error("expected a grant");
    grant.release();
    expect(limiter.acquire("a", "ip").ok).toBe(true);
  });
});
