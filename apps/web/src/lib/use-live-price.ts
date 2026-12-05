"use client";

import { liveEventSchemas } from "@holyfake/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "./api";
import { coalesce } from "./coalesce";
import {
  afterEnd,
  applyLiveEvent,
  initialLive,
  isLive,
  type LiveState,
  parseLiveEvent,
  reconnectDelayMs,
} from "./live";

/** At most this often does a burst of stream events reach React (and so the number and chart). */
export const LIVE_RENDER_MS = 500;

const EVENT_NAMES = Object.keys(liveEventSchemas);

function subscribeTo(events: string[], target: () => EventTarget) {
  return (onChange: () => void) => {
    const t = target();
    for (const e of events) t.addEventListener(e, onChange);
    return () => {
      for (const e of events) t.removeEventListener(e, onChange);
    };
  };
}

const subscribeVisible = subscribeTo(["visibilitychange"], () => document);
const subscribeOnline = subscribeTo(["online", "offline"], () => window);

/** False on the server and during hydration, so a stream never opens before the page is up. */
function useBrowserFlag(subscribe: (cb: () => void) => () => void, read: () => boolean) {
  return useSyncExternalStore(subscribe, read, () => false);
}

type Held = { id: string; state: LiveState };

/**
 * The live price of an open market, from `GET /markets/:id/live` (docs/measurements/
 * coingecko-websocket-2026-12-05.md). One EventSource at most, and only while the market page is
 * mounted, `enabled` (the market is open), the tab is visible and the browser is online. It is
 * closed on unmount, hidden tab, offline, market close, `end` and errors; after an error or an
 * `end` it reopens with growing waits. Events are parsed at the boundary and reach React at most
 * every `LIVE_RENDER_MS`.
 */
export function useLivePrice(marketId: string, enabled: boolean) {
  const visible = useBrowserFlag(subscribeVisible, () => document.visibilityState === "visible");
  const online = useBrowserFlag(subscribeOnline, () => navigator.onLine);
  const [held, setHeld] = useState<Held>({ id: marketId, state: initialLive });
  const heldRef = useRef(held);
  heldRef.current = held;
  const active = enabled && visible && online;

  useEffect(() => {
    if (!active) return;
    const url = `${api.defaults.baseURL}/markets/${encodeURIComponent(marketId)}/live`;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    // The price is kept across reopens (it is compared by time with the polled one); the rest
    // starts over with each stream.
    let acc: LiveState = {
      ...initialLive,
      price: heldRef.current.id === marketId ? heldRef.current.state.price : null,
    };
    const flush = coalesce(() => setHeld({ id: marketId, state: acc }), LIVE_RENDER_MS);

    function closeSource() {
      source?.close();
      source = null;
    }

    function scheduleReopen() {
      acc = { ...acc, mode: "poll", wsPrice: false, candles: [] };
      flush.call();
      retry = setTimeout(open, reconnectDelayMs(attempt++));
    }

    function handle(name: string, data: string) {
      const event = parseLiveEvent(name, data);
      if (!event) return;
      if (event.name === "end") {
        closeSource();
        if (afterEnd(event.data.reason) === "reopen") scheduleReopen();
        else {
          acc = { ...acc, mode: "poll", wsPrice: false, candles: [] };
          flush.call();
        }
        return;
      }
      if (event.name === "status" ? event.data.mode === "live" : event.name === "price") {
        attempt = 0;
      }
      acc = applyLiveEvent(acc, event);
      flush.call();
    }

    function open() {
      closeSource();
      const es = new EventSource(url);
      source = es;
      for (const name of EVENT_NAMES) {
        es.addEventListener(name, (e) => handle(name, (e as MessageEvent<string>).data));
      }
      // EventSource would retry by itself and could pile up behind a refusal (409, 429); this
      // closes it and uses our own schedule instead.
      es.onerror = () => {
        closeSource();
        scheduleReopen();
      };
    }

    open();
    return () => {
      clearTimeout(retry);
      flush.cancel();
      closeSource();
      setHeld({ id: marketId, state: { ...acc, mode: "poll", wsPrice: false, candles: [] } });
    };
  }, [marketId, active]);

  const state = held.id === marketId ? held.state : initialLive;
  return { price: state.price, candles: state.candles, live: active && isLive(state) };
}
