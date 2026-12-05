import { z } from "zod";

/**
 * The pure part of the live price hub: message parsing, the daily budget, the reconnect schedule,
 * which pools hold an upstream subscription, and the stream limits. No timers, sockets or clocks:
 * every function takes the time in unix milliseconds.
 */

/** A JS number as a plain decimal string, never in exponent notation (memecoin prices are tiny). */
export function decimal(n: number): string {
  const text = String(n);
  const match = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (!match) return text;
  const [, sign, lead, frac = "", exp] = match;
  const digits = lead + frac;
  const point = 1 + Number(exp);
  if (point <= 0) return `${sign}0.${"0".repeat(-point)}${digits}`;
  if (point >= digits.length) return sign + digits + "0".repeat(point - digits.length);
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** What one upstream text frame means to the hub. */
export type Upstream =
  | {
      kind: "candle";
      pool: string;
      t: number;
      o: string;
      h: string;
      l: string;
      c: string;
      v: string;
    }
  | { kind: "connected" }
  | { kind: "welcome" }
  | { kind: "confirmed"; channel: string }
  | { kind: "ack"; code: number; message: string }
  | { kind: "unknown" };

const candleMessage = z.object({
  ch: z.literal("G3"),
  pa: z.string(),
  t: z.number().int(),
  o: z.number(),
  h: z.number(),
  l: z.number(),
  c: z.number(),
  v: z.number().nullable().optional(),
});
const codeMessage = z.object({ code: z.number().int(), message: z.string().optional() });
const typeMessage = z.object({ type: z.string(), identifier: z.string().optional() });
const identifier = z.object({ channel: z.string() });

/** Parses one OnchainOHLCV stream frame. Anything else that is not a known reply is "unknown". */
export function parseUpstream(text: string): Upstream {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { kind: "unknown" };
  }
  const candle = candleMessage.safeParse(json);
  if (candle.success) {
    const m = candle.data;
    return {
      kind: "candle",
      pool: m.pa,
      t: m.t,
      o: decimal(m.o),
      h: decimal(m.h),
      l: decimal(m.l),
      c: decimal(m.c),
      v: decimal(m.v ?? 0),
    };
  }
  const typed = typeMessage.safeParse(json);
  if (typed.success) {
    if (typed.data.type === "welcome") return { kind: "welcome" };
    if (typed.data.type === "confirm_subscription" && typed.data.identifier) {
      try {
        const id = identifier.safeParse(JSON.parse(typed.data.identifier));
        if (id.success) return { kind: "confirmed", channel: id.data.channel };
      } catch {}
    }
    return { kind: "unknown" };
  }
  const coded = codeMessage.safeParse(json);
  if (coded.success) {
    if (coded.data.code === 3000) return { kind: "connected" };
    return { kind: "ack", code: coded.data.code, message: coded.data.message ?? "" };
  }
  return { kind: "unknown" };
}

/** Upstream messages counted for one UTC day. */
export interface Budget {
  /** YYYY-MM-DD, UTC. */
  day: string;
  messages: number;
}

export interface BudgetLimits {
  creditsPerDay: number;
  creditsPerMessage: number;
}

export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const newBudget = (ms: number): Budget => ({ day: utcDay(ms), messages: 0 });

/** A budget for `ms`'s day: the same one, or a fresh one once the UTC day has changed. */
export const budgetOn = (budget: Budget, ms: number): Budget =>
  budget.day === utcDay(ms) ? budget : newBudget(ms);

export function countMessage(budget: Budget, ms: number): Budget {
  const today = budgetOn(budget, ms);
  return { day: today.day, messages: today.messages + 1 };
}

/** Credits are counted in tenths so 0.1 per message adds up exactly. */
export const creditsUsed = (budget: Budget, limits: BudgetLimits): number =>
  Math.round(budget.messages * limits.creditsPerMessage * 1000) / 1000;

export function budgetSpent(budget: Budget, ms: number, limits: BudgetLimits): boolean {
  return creditsUsed(budgetOn(budget, ms), limits) >= limits.creditsPerDay;
}

export function msUntilNextUtcDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - ms;
}

/** Exponential backoff with "equal jitter": between half and all of min(maxMs, baseMs * 2^attempt). */
export function backoffDelayMs(
  attempt: number,
  { baseMs, maxMs }: { baseMs: number; maxMs: number },
  random: () => number = Math.random,
): number {
  const cap = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.round(cap / 2 + random() * (cap / 2));
}

/** One pool the hub knows about: watched now, or subscribed upstream and in its grace period. */
export interface PoolState {
  viewers: number;
  /** When the last viewer left. null while someone watches. */
  idleSince: number | null;
  /** When the current run of viewers began: who waits longest gets a free slot first. */
  wantedSince: number;
  /** Whether the hub wants this pool on the upstream socket. */
  subscribed: boolean;
}

export type Pools = ReadonlyMap<string, PoolState>;

export function addViewer(pools: Pools, pool: string, ms: number): Pools {
  const next = new Map(pools);
  const prev = pools.get(pool);
  next.set(pool, {
    viewers: (prev?.viewers ?? 0) + 1,
    idleSince: null,
    wantedSince: prev && prev.viewers > 0 ? prev.wantedSince : ms,
    subscribed: prev?.subscribed ?? false,
  });
  return next;
}

export function removeViewer(pools: Pools, pool: string, ms: number): Pools {
  const prev = pools.get(pool);
  if (!prev || prev.viewers === 0) return pools;
  const next = new Map(pools);
  const viewers = prev.viewers - 1;
  next.set(pool, { ...prev, viewers, idleSince: viewers === 0 ? ms : null });
  return next;
}

export interface PlanOptions {
  maxPools: number;
  graceMs: number;
  /** false while there is no key, the plan refused, or the day's budget is spent. */
  allowed: boolean;
}

/**
 * Which pools hold an upstream subscription at `ms`. Idle pools past their grace period are
 * dropped. A watched pool beyond `maxPools` takes the slot of the pool that went idle first, or
 * waits (polled prices) until a slot frees.
 */
export function planPools(pools: Pools, ms: number, opts: PlanOptions): Pools {
  const next = new Map<string, PoolState>();
  for (const [pool, state] of pools) {
    const expired = state.idleSince !== null && ms - state.idleSince >= opts.graceMs;
    const subscribed = state.subscribed && opts.allowed && !expired;
    if (state.viewers > 0 || subscribed) next.set(pool, { ...state, subscribed });
  }
  if (!opts.allowed) return next;

  const waiting = [...next]
    .filter(([, s]) => s.viewers > 0 && !s.subscribed)
    .sort(([, a], [, b]) => a.wantedSince - b.wantedSince);
  for (const [pool, state] of waiting) {
    const used = [...next.values()].filter((s) => s.subscribed).length;
    if (used >= opts.maxPools) {
      const idle = [...next]
        .filter(([, s]) => s.subscribed && s.viewers === 0)
        .sort(([, a], [, b]) => (a.idleSince ?? 0) - (b.idleSince ?? 0))[0];
      if (!idle) break;
      next.delete(idle[0]);
    }
    next.set(pool, { ...state, subscribed: true });
  }
  return next;
}

/** The set_pools and unset_pools a plan change needs. */
export function subscriptionChanges(prev: Pools, next: Pools): { set: string[]; unset: string[] } {
  const on = (pools: Pools) =>
    new Set([...pools].filter(([, s]) => s.subscribed).map(([pool]) => pool));
  const before = on(prev);
  const after = on(next);
  return {
    set: [...after].filter((p) => !before.has(p)),
    unset: [...before].filter((p) => !after.has(p)),
  };
}

/** Counts open SSE streams per client IP and in all. */
export function createStreamGate({ maxPerIp, maxTotal }: { maxPerIp: number; maxTotal: number }) {
  const perIp = new Map<string, number>();
  let open = 0;
  return {
    get open() {
      return open;
    },
    tryOpen(ip: string): boolean {
      const mine = perIp.get(ip) ?? 0;
      if (mine >= maxPerIp || open >= maxTotal) return false;
      perIp.set(ip, mine + 1);
      open++;
      return true;
    },
    close(ip: string): void {
      const mine = perIp.get(ip) ?? 0;
      if (mine === 0) return;
      if (mine === 1) perIp.delete(ip);
      else perIp.set(ip, mine - 1);
      open--;
    },
  };
}

export type StreamGate = ReturnType<typeof createStreamGate>;
