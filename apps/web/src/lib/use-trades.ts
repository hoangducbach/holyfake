"use client";

import type { Trade } from "@holyfake/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, fetchTrades } from "./api";
import { useStreamAllowed } from "./browser-flags";
import { coalesce } from "./coalesce";
import { reconnectDelayMs } from "./live";
import { NEW_MARK_MS } from "./motion";
import {
  afterTradeEnd,
  emptyFeed,
  type Feed,
  mergeTrades,
  parseTradeEvent,
  receive,
  TRADES_RENDER_MS,
} from "./trades";

const EVENT_NAMES = ["trade", "end"];

type Held = { id: string; feed: Feed };

/**
 * A market's transactions: the list from `GET /markets/:id/trades`, and while `streamEnabled`
 * (the market is open) new ones from `GET /markets/:id/trades/stream`. Like the price stream,
 * one EventSource at most, only while the page is mounted, the tab is visible and the browser is
 * online; closed on `end` and errors, reopened with growing waits unless the market closed. A
 * failing or missing list is just "no transactions": no retries, no error for the page.
 */
export function useTrades(marketId: string, streamEnabled: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["trades", marketId],
    queryFn: () => fetchTrades(marketId),
    retry: false,
    staleTime: 30_000,
    // The API reads a market's history from the chain the first time anyone asks, and answers
    // before that read is done; asking again picks it up. It answers from its own database.
    refetchInterval: 20_000,
  });
  const allowed = useStreamAllowed();
  const active = streamEnabled && allowed;
  const [held, setHeld] = useState<Held>({ id: marketId, feed: emptyFeed });
  const opened = useRef(false);

  useEffect(() => {
    if (!active) return;
    // After a gap (hidden tab, lost connection) the list is read again to fill what was missed.
    if (opened.current) void client.invalidateQueries({ queryKey: ["trades", marketId] });
    opened.current = true;

    const url = `${api.defaults.baseURL}/markets/${encodeURIComponent(marketId)}/trades/stream`;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let pending: Trade[] = [];
    const flush = coalesce(() => {
      const batch = pending;
      pending = [];
      setHeld((h) => {
        const base = h.id === marketId ? h.feed : emptyFeed;
        return { id: marketId, feed: receive(base, batch) };
      });
    }, TRADES_RENDER_MS);

    function closeSource() {
      source?.close();
      source = null;
    }

    function scheduleReopen() {
      retry = setTimeout(open, reconnectDelayMs(attempt++));
    }

    function handle(name: string, data: string) {
      const event = parseTradeEvent(name, data);
      if (!event) return;
      if (event.name === "end") {
        closeSource();
        if (afterTradeEnd(event.data.reason) === "reopen") scheduleReopen();
        return;
      }
      attempt = 0;
      pending.push(event.data);
      flush.call();
    }

    function open() {
      closeSource();
      const es = new EventSource(url);
      source = es;
      for (const name of EVENT_NAMES) {
        es.addEventListener(name, (e) => handle(name, (e as MessageEvent<string>).data));
      }
      // EventSource would retry by itself and could pile up behind a refusal; this uses our own schedule.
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
    };
  }, [marketId, active, client]);

  const feed = held.id === marketId ? held.feed : emptyFeed;
  const trades = useMemo(() => mergeTrades(query.data ?? [], feed.streamed), [query.data, feed]);

  // One short mark on the card header per batch, gone after `NEW_MARK_MS`.
  const { seq, last } = feed;
  const [mark, setMark] = useState<{ seq: number; count: number } | null>(null);
  useEffect(() => {
    if (seq === 0) return;
    setMark({ seq, count: last.length });
    const timer = setTimeout(() => setMark(null), NEW_MARK_MS);
    return () => clearTimeout(timer);
  }, [seq, last]);

  return {
    trades,
    fresh: feed.fresh,
    last,
    mark,
    loading: query.isPending && trades.length === 0,
  };
}
