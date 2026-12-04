export type Grant = { ok: true; release: () => void } | { ok: false; retryAfterSec: number };

export interface FaucetLimiter {
  /**
   * Takes a grant for `wallet` from client `ip`, or says how many seconds to wait. `release` gives
   * the grant back, for a mint that failed.
   */
  acquire(wallet: string, ip: string): Grant;
}

const HOUR_SEC = 3600;

/** In-memory: one grant per wallet per cooldown, at most perIpPerHour per IP per hour. `now` is unix seconds. */
export function createFaucetLimiter({
  perWalletCooldownSec,
  perIpPerHour,
  now,
}: {
  perWalletCooldownSec: number;
  perIpPerHour: number;
  now: () => number;
}): FaucetLimiter {
  const walletGrantedAt = new Map<string, number>();
  const ipGrantedAt = new Map<string, number[]>();

  function prune(t: number) {
    for (const [wallet, at] of walletGrantedAt) {
      if (at + perWalletCooldownSec <= t) walletGrantedAt.delete(wallet);
    }
    for (const [ip, times] of ipGrantedAt) {
      const live = times.filter((at) => at + HOUR_SEC > t);
      if (live.length === 0) ipGrantedAt.delete(ip);
      else ipGrantedAt.set(ip, live);
    }
  }

  return {
    acquire(wallet, ip) {
      const t = now();
      prune(t);
      const walletAt = walletGrantedAt.get(wallet);
      const ipTimes = ipGrantedAt.get(ip) ?? [];
      const waits: number[] = [];
      if (walletAt !== undefined) waits.push(walletAt + perWalletCooldownSec - t);
      const oldest = ipTimes[0];
      if (ipTimes.length >= perIpPerHour && oldest !== undefined) waits.push(oldest + HOUR_SEC - t);
      if (waits.length > 0) return { ok: false, retryAfterSec: Math.max(...waits) };

      walletGrantedAt.set(wallet, t);
      ipGrantedAt.set(ip, [...ipTimes, t]);
      return {
        ok: true,
        release() {
          if (walletGrantedAt.get(wallet) === t) walletGrantedAt.delete(wallet);
          const times = ipGrantedAt.get(ip);
          const i = times?.indexOf(t) ?? -1;
          if (times && i >= 0) times.splice(i, 1);
        },
      };
    },
  };
}
