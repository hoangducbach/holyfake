"use client";

import { Card, Chip, EmptyState, Skeleton } from "@heroui/react";
import { ArrowLeftRight, Layers } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { labels } from "@/data/labels";
import type { Market } from "@/data/types";
import { shortAddress } from "@/lib/format";
import {
  DROP_OFFSET,
  dropSpring,
  ease,
  enter,
  exit,
  FLASH_OPACITY,
  FLASH_SECONDS,
  OFFSET,
  spring,
} from "@/lib/motion";
import { type TradeRow, toRow } from "@/lib/trades";
import { useNow } from "@/lib/use-now";
import { useTrades } from "@/lib/use-trades";
import { OutcomeChip, outcomeStyle } from "./outcome";
import { useClock } from "./time";
import { useWallet } from "./wallet/wallet-provider";

/** The same columns for the header and every row; on a phone a row is two lines instead. */
const COLUMNS = "sm:grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1.6fr)_6rem_6rem]";

const flash = {
  default: "bg-default",
  success: "bg-success",
  danger: "bg-danger",
  warning: "bg-warning",
} as const;

const actionName = {
  buy: labels.trades.bought,
  sell: labels.trades.sold,
  mint_set: labels.trades.madeSets,
  merge_set: labels.trades.returnedSets,
} as const;

function Action({ row }: { row: TradeRow }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {row.outcome === null ? (
        <>
          <Layers aria-hidden className={`size-4 shrink-0 ${outcomeStyle.touch.text}`} />
          <span className="font-medium">{actionName[row.kind]}</span>
        </>
      ) : (
        <>
          <span className="font-medium">{actionName[row.kind]}</span>
          <OutcomeChip pick={row.outcome} size="sm" />
        </>
      )}
    </span>
  );
}

function TradeItem({ row, clock }: { row: TradeRow; clock: (ts: number) => string }) {
  const { fresh } = row;
  const grand = fresh !== null && !fresh.calm;
  return (
    <motion.li
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 overflow-hidden border-b border-border px-4 py-3 last:border-b-0 ${COLUMNS}`}
      exit={{ opacity: 0, transition: exit }}
      initial={
        fresh === null
          ? false
          : grand
            ? { opacity: 0, y: -DROP_OFFSET, scale: 0.96 }
            : { opacity: 0, y: -OFFSET, scale: 1 }
      }
      layout="position"
      transition={{
        ...(grand ? dropSpring : enter),
        delay: fresh?.delay ?? 0,
        layout: spring.settle,
      }}
    >
      {grand ? (
        <motion.span
          animate={{ opacity: 0 }}
          aria-hidden
          className={`pointer-events-none absolute inset-0 ${flash[outcomeStyle[row.tone].color]}`}
          initial={{ opacity: FLASH_OPACITY }}
          transition={{ delay: fresh.delay + 0.05, duration: FLASH_SECONDS, ease: ease.in }}
        />
      ) : null}
      <div className="relative col-start-1 row-start-1 min-w-0 sm:col-start-3">
        <Action row={row} />
      </div>
      <div className="relative col-start-2 row-start-1 text-right font-medium tabular-nums sm:col-start-5">
        {row.amount}
      </div>
      <div className="relative col-span-2 row-start-2 flex min-w-0 items-center gap-2 text-sm text-muted sm:contents">
        <span className="tabular-nums sm:col-start-1 sm:row-start-1">{clock(row.ts)}</span>
        <span className="flex min-w-0 items-center gap-2 sm:col-start-2 sm:row-start-1">
          <span className="truncate tabular-nums">{shortAddress(row.wallet)}</span>
          {row.mine ? (
            <Chip color="accent" size="sm" variant="soft">
              <Chip.Label className="[.light_&]:text-foreground">{labels.trades.you}</Chip.Label>
            </Chip>
          ) : null}
        </span>
        <span className="ml-auto tabular-nums sm:col-start-4 sm:row-start-1 sm:ml-0 sm:text-right">
          {row.tokens}
          <span className="sr-only"> {labels.trades.colTokens}</span>
        </span>
      </div>
    </motion.li>
  );
}

function ColumnHeader() {
  return (
    <div
      aria-hidden
      className={`hidden gap-x-3 border-b border-border px-4 pb-2 text-sm text-muted sm:grid ${COLUMNS}`}
    >
      <span>{labels.trades.colTime}</span>
      <span>{labels.trades.colTrader}</span>
      <span>{labels.trades.colAction}</span>
      <span className="text-right">{labels.trades.colTokens}</span>
      <span className="text-right">{labels.trades.colAmount}</span>
    </div>
  );
}

function TradesSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only" role="status">
        {labels.trades.loading}
      </span>
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton className="h-12 rounded-md" key={i} />
      ))}
    </div>
  );
}

function TradesEmpty() {
  return (
    <EmptyState className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <ArrowLeftRight aria-hidden className="size-8 text-muted" />
      <div className="flex flex-col gap-1">
        <p className="text-base font-medium">{labels.trades.emptyTitle}</p>
        <p className="text-sm text-muted">{labels.trades.emptyBody}</p>
      </div>
    </EmptyState>
  );
}

/**
 * The market's transactions, newest first. A trade that arrives while the page is open drops in
 * with a spring, flashes in its outcome's colour and pushes the older rows down; the header
 * shows a short "New" mark and one polite line tells screen readers. The first list is static.
 */
export function TradesCard({ market }: { market: Market }) {
  const now = useNow();
  const streaming = market.state === "open" && now !== null && now < market.closeTs;
  const { trades, fresh, last, mark, loading } = useTrades(market.id, streaming);
  const { account } = useWallet();
  const clock = useClock();
  const me = account?.address ?? null;
  const rows = trades.map((t) => toRow(t, me, fresh));
  const first = last[0];
  let announcement = "";
  if (first !== undefined && last.length > 1) {
    announcement = labels.trades.announceMany(last.length);
  } else if (first !== undefined) {
    const row = toRow(first, me, fresh);
    const what = row.outcome
      ? `${actionName[row.kind]} ${labels.outcome.name(row.outcome)}`
      : actionName[row.kind];
    announcement = labels.trades.announceOne(what, row.amount);
  }

  return (
    <Card>
      <Card.Header className="flex-row items-center justify-between gap-2">
        <Card.Title className="text-lg font-medium">{labels.trades.title}</Card.Title>
        <AnimatePresence initial={false}>
          {mark ? (
            <motion.span
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, transition: exit }}
              initial={{ opacity: 0, scale: 0.4 }}
              key={mark.seq}
              transition={spring.pop}
            >
              <Chip color="accent" size="sm" variant="primary">
                <Chip.Label>
                  {mark.count > 1 ? labels.trades.newMany(mark.count) : labels.trades.newOne}
                </Chip.Label>
              </Chip>
            </motion.span>
          ) : null}
        </AnimatePresence>
      </Card.Header>
      <Card.Content className="min-h-72">
        <span className="sr-only" role="status">
          {announcement}
        </span>
        {loading ? (
          <TradesSkeleton />
        ) : rows.length === 0 ? (
          <TradesEmpty />
        ) : (
          <>
            <ColumnHeader />
            <ul aria-label={labels.trades.listLabel} className="relative">
              <AnimatePresence initial={false} mode="popLayout">
                {rows.map((row) => (
                  <TradeItem clock={clock} key={row.id} row={row} />
                ))}
              </AnimatePresence>
            </ul>
          </>
        )}
      </Card.Content>
    </Card>
  );
}
