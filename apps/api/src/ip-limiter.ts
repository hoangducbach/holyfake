export type IpGrant = { ok: true } | { ok: false; retryAfterSec: number };

export interface IpLimiter {
  /** Counts one request from `ip`, or says how many seconds until it may send another. */
  acquire(ip: string): IpGrant;
}

const WINDOW_SEC = 60;

/** In-memory sliding window: at most `perMinute` requests per IP in any 60 seconds. `now` is unix seconds. */
export function createIpLimiter({
  perMinute,
  now,
}: {
  perMinute: number;
  now: () => number;
}): IpLimiter {
  const seen = new Map<string, number[]>();

  return {
    acquire(ip) {
      const t = now();
      for (const [key, times] of seen) {
        const live = times.filter((at) => at + WINDOW_SEC > t);
        if (live.length === 0) seen.delete(key);
        else seen.set(key, live);
      }
      const times = seen.get(ip) ?? [];
      const oldest = times[0];
      if (times.length >= perMinute && oldest !== undefined) {
        return { ok: false, retryAfterSec: oldest + WINDOW_SEC - t };
      }
      seen.set(ip, [...times, t]);
      return { ok: true };
    },
  };
}
