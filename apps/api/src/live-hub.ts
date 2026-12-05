import type { LiveCandle, LiveEnd, LivePrice, LiveStats, LiveStatus } from "@holyfake/core";
import {
  addViewer,
  type Budget,
  backoffDelayMs,
  budgetOn,
  budgetSpent,
  countMessage,
  creditsUsed,
  newBudget,
  type Pools,
  parseUpstream,
  planPools,
  removeViewer,
  subscriptionChanges,
} from "./live-core";

/** The I/O edge: one upstream WebSocket. The adapter answers pings and holds the key. */
export interface UpstreamHandlers {
  onOpen(): void;
  onText(text: string): void;
  /** A ping or pong frame: the connection is alive. */
  onAlive(): void;
  /** Called once per socket. `httpStatus` is set when the handshake was refused. */
  onClose(info: { code: number; httpStatus?: number }): void;
}
export interface UpstreamSocket {
  send(text: string): void;
  /** Ends the socket at once. */
  close(): void;
}
export type Connect = (handlers: UpstreamHandlers) => UpstreamSocket;

export type HubEvent =
  | { type: "price"; price: LivePrice }
  | { type: "candle"; candle: LiveCandle }
  | { type: "status"; status: LiveStatus }
  | { type: "end"; end: LiveEnd };

export interface LiveHubLimits {
  graceSeconds: number;
  creditsPerDay: number;
  creditsPerMessage: number;
  maxPools: number;
  backoff: { baseMs: number; maxMs: number };
  /** No frame or ping for this long: the socket is dropped and reopened. The server pings every 10 s. */
  staleSeconds: number;
  /** After a refused handshake (key or plan), wait this long before trying again. */
  refusedRetrySeconds: number;
}

export interface LiveHub {
  /** Starts watching a pool. The listener gets the current status at once. Returns the unwatch. */
  watch(pool: string, listener: (event: HubEvent) => void): () => void;
  status(pool: string): LiveStatus;
  stats(): Omit<LiveStats, "streams">;
  /** Ends every watcher's stream and the upstream socket. */
  close(): void;
}

export const NETWORK = "solana";
const CHANNEL = JSON.stringify({ channel: "OnchainOHLCV" });
const TICK_MS = 1000;
const REFUSED_STATUSES = new Set([401, 403]);

type Upstream =
  | { phase: "idle" }
  | { phase: "connecting" | "open"; socket: UpstreamSocket; lastSeen: number }
  | { phase: "retrying"; timer: ReturnType<typeof setTimeout> };

/**
 * Viewers of a market's pool share one upstream subscription on one shared CoinGecko socket
 * (OnchainOHLCV, 1-minute candles of the base token). Decisions come from live-core; this keeps
 * the timers and the socket. Every upstream text frame counts against the daily credit budget.
 */
export function createLiveHub({
  connect,
  limits,
  log,
  random = Math.random,
}: {
  /** null when there is no key: the hub only reports "poll". */
  connect: Connect | null;
  limits: LiveHubLimits;
  log: (msg: string, fields?: Record<string, unknown>) => void;
  random?: () => number;
}): LiveHub {
  let pools: Pools = new Map();
  let budget: Budget = newBudget(Date.now());
  let upstream: Upstream = { phase: "idle" };
  let confirmed = false;
  let attempt = 0;
  let refusedUntil = 0;
  let wasSpent = false;
  let ticker: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  const listeners = new Map<string, Set<(event: HubEvent) => void>>();
  const lastStatus = new Map<string, string>();
  /** Open time of the newest candle seen per pool. */
  const newestCandle = new Map<string, number>();
  const limitsOfBudget = {
    creditsPerDay: limits.creditsPerDay,
    creditsPerMessage: limits.creditsPerMessage,
  };

  const spent = () => budgetSpent(budget, Date.now(), limitsOfBudget);
  const refused = () => Date.now() < refusedUntil;
  const allowed = () => connect !== null && !refused() && !spent();

  function status(pool: string): LiveStatus {
    if (!connect) return { mode: "poll", reason: "no_key" };
    if (refused()) return { mode: "poll", reason: "refused" };
    if (spent()) return { mode: "poll", reason: "budget_spent" };
    if (!pools.get(pool)?.subscribed) return { mode: "poll", reason: "pool_limit" };
    if (upstream.phase === "open" && confirmed) return { mode: "live" };
    return { mode: "poll", reason: "connecting" };
  }

  function emit(pool: string, event: HubEvent) {
    for (const listener of listeners.get(pool) ?? []) listener(event);
  }

  function emitStatuses() {
    for (const pool of listeners.keys()) {
      const now = status(pool);
      const key = JSON.stringify(now);
      if (lastStatus.get(pool) === key) continue;
      lastStatus.set(pool, key);
      emit(pool, { type: "status", status: now });
    }
  }

  function send(message: object) {
    if (upstream.phase === "open" || upstream.phase === "connecting") {
      upstream.socket.send(JSON.stringify(message));
    }
  }

  function poolMessage(action: "set_pools" | "unset_pools", list: string[]) {
    send({
      command: "message",
      identifier: CHANNEL,
      data: JSON.stringify({
        "network_id:pool_addresses": list.map((p) => `${NETWORK}:${p}`),
        interval: "1m",
        token: "base",
        action,
      }),
    });
    for (const pool of list)
      log(`live pool ${action === "set_pools" ? "subscribed" : "unsubscribed"}`, { pool });
  }

  const subscribedPools = () => [...pools].filter(([, s]) => s.subscribed).map(([p]) => p);

  function closeSocket(reason: string) {
    if (upstream.phase === "open" || upstream.phase === "connecting") {
      upstream.socket.close();
      log("live upstream closed", { reason });
    }
    if (upstream.phase === "retrying") clearTimeout(upstream.timer);
    upstream = { phase: "idle" };
    confirmed = false;
  }

  function openSocket() {
    log("live upstream connecting", { attempt });
    confirmed = false;
    let socket: UpstreamSocket | null = null;
    const current = () =>
      socket !== null &&
      (upstream.phase === "connecting" || upstream.phase === "open") &&
      upstream.socket === socket;
    const handlers: UpstreamHandlers = {
      onOpen: () => {
        if (!current()) return;
        if (upstream.phase === "connecting") upstream = { ...upstream, phase: "open" };
        send({ command: "subscribe", identifier: CHANNEL });
      },
      onText: (text) => {
        if (!current()) return;
        alive();
        onText(text);
      },
      onAlive: () => {
        if (current()) alive();
      },
      onClose: (info) => {
        if (!current()) return;
        upstream = { phase: "idle" };
        confirmed = false;
        if (info.httpStatus !== undefined && REFUSED_STATUSES.has(info.httpStatus)) {
          refusedUntil = Date.now() + limits.refusedRetrySeconds * 1000;
          log("live upstream refused", { httpStatus: info.httpStatus });
        } else {
          log("live upstream dropped", { code: info.code, httpStatus: info.httpStatus });
          scheduleRetry();
        }
        reconcile();
      },
    };
    if (!connect) return;
    socket = connect(handlers);
    upstream = { phase: "connecting", socket, lastSeen: Date.now() };
  }

  function alive() {
    if (upstream.phase === "connecting" || upstream.phase === "open") {
      upstream = { ...upstream, lastSeen: Date.now() };
    }
  }

  function scheduleRetry() {
    const delay = backoffDelayMs(attempt, limits.backoff, random);
    attempt++;
    const timer = setTimeout(() => {
      upstream = { phase: "idle" };
      reconcile();
    }, delay);
    upstream = { phase: "retrying", timer };
  }

  function onText(text: string) {
    budget = countMessage(budget, Date.now());
    const message = parseUpstream(text);
    if (message.kind === "confirmed" && message.channel === "OnchainOHLCV") {
      confirmed = true;
      attempt = 0;
      const all = subscribedPools();
      if (all.length > 0) poolMessage("set_pools", all);
      emitStatuses();
    } else if (message.kind === "candle" && pools.get(message.pool)?.subscribed) {
      const { kind: _, pool, ...candle } = message;
      emit(pool, { type: "candle", candle });
      // CoinGecko keeps correcting a minute for a few minutes after it ends (measured). Only the
      // newest minute's close is the price now.
      if (candle.t >= (newestCandle.get(pool) ?? 0)) {
        newestCandle.set(pool, candle.t);
        emit(pool, {
          type: "price",
          price: { price: candle.c, t: Math.floor(Date.now() / 1000), source: "ws" },
        });
      }
    } else if (message.kind === "ack" && message.code !== 2000) {
      log("live upstream reply", { code: message.code, message: message.message });
    }
    if (spent()) reconcile();
  }

  function reconcile() {
    if (closed) return;
    const now = Date.now();
    budget = budgetOn(budget, now);
    const isSpent = spent();
    if (isSpent && !wasSpent)
      log("live budget spent", { day: budget.day, messages: budget.messages });
    wasSpent = isSpent;

    const next = planPools(pools, now, {
      maxPools: limits.maxPools,
      graceMs: limits.graceSeconds * 1000,
      allowed: allowed(),
    });
    const changes = subscriptionChanges(pools, next);
    pools = next;
    for (const pool of newestCandle.keys())
      if (!pools.get(pool)?.subscribed) newestCandle.delete(pool);
    const wanted = subscribedPools().length > 0;

    if (!wanted) {
      if (upstream.phase !== "idle") {
        if (confirmed && changes.unset.length > 0) poolMessage("unset_pools", changes.unset);
        closeSocket("no pool subscribed");
      }
    } else if (upstream.phase === "idle") {
      openSocket();
    } else if (confirmed) {
      if (changes.unset.length > 0) poolMessage("unset_pools", changes.unset);
      if (changes.set.length > 0) poolMessage("set_pools", changes.set);
    }

    if (
      (upstream.phase === "open" || upstream.phase === "connecting") &&
      now - upstream.lastSeen > limits.staleSeconds * 1000
    ) {
      log("live upstream silent", { seconds: Math.round((now - upstream.lastSeen) / 1000) });
      const socket = upstream.socket;
      upstream = { phase: "idle" };
      confirmed = false;
      socket.close();
      scheduleRetry();
    }

    emitStatuses();
    const active = pools.size > 0 || upstream.phase !== "idle";
    if (active && !ticker) ticker = setInterval(reconcile, TICK_MS);
    if (!active && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  }

  return {
    watch(pool, listener) {
      pools = addViewer(pools, pool, Date.now());
      reconcile();
      const set = listeners.get(pool) ?? new Set();
      set.add(listener);
      listeners.set(pool, set);
      const now = status(pool);
      lastStatus.set(pool, JSON.stringify(now));
      listener({ type: "status", status: now });
      let watching = true;
      return () => {
        if (!watching) return;
        watching = false;
        set.delete(listener);
        if (set.size === 0) {
          listeners.delete(pool);
          lastStatus.delete(pool);
        }
        pools = removeViewer(pools, pool, Date.now());
        reconcile();
      };
    },
    status,
    stats() {
      const today = budgetOn(budget, Date.now());
      return {
        day: today.day,
        messages: today.messages,
        credits: creditsUsed(today, limitsOfBudget),
        creditsPerDay: limits.creditsPerDay,
        budgetSpent: spent(),
        upstream: !connect
          ? "no_key"
          : refused()
            ? "refused"
            : spent()
              ? "budget_spent"
              : upstream.phase === "connecting" || (upstream.phase === "open" && !confirmed)
                ? "connecting"
                : upstream.phase,
        pools: [...pools].map(([pool, s]) => ({
          pool,
          viewers: s.viewers,
          subscribed: s.subscribed,
        })),
      };
    },
    close() {
      closed = true;
      for (const pool of [...listeners.keys()]) {
        emit(pool, { type: "end", end: { reason: "server_closing" } });
      }
      listeners.clear();
      closeSocket("hub closed");
      if (ticker) clearInterval(ticker);
      ticker = null;
    },
  };
}
