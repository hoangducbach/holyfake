"use client";

import { Chip, Label, ProgressBar, useIsHydrated } from "@heroui/react";
import { Clock } from "lucide-react";
import { labels } from "@/data/labels";
import { formatClock, formatTimeLeft } from "@/lib/format";
import { isStale } from "@/lib/market";
import { useNow } from "@/lib/use-now";
import { LiveValue } from "./motion";

/**
 * Formats a unix time as hh:mm on the reader's own clock. Until hydration it returns a placeholder
 * of the same width, so the server never renders a time zone the browser disagrees with.
 */
export function useClock(): (ts: number) => string {
  const hydrated = useIsHydrated();
  return (ts) => (hydrated ? formatClock(ts) : "--:--");
}

/** Countdown text that ticks every second. */
export function TimeLeft({ to }: { to: number }) {
  const now = useNow();
  return <span className="tabular-nums">{now === null ? "--" : formatTimeLeft(to - now)}</span>;
}

/** Time left in a window as a bar plus text, for a card footer or the state panel. */
export function TimeLeftBar({
  from,
  to,
  label,
  size = "sm",
}: {
  from: number;
  to: number;
  label: string;
  size?: "sm" | "md";
}) {
  const now = useNow();
  const elapsed = now === null ? 0 : Math.min(Math.max(now - from, 0), to - from);
  const valueLabel = now === null ? "--" : formatTimeLeft(to - now);
  // The last minute counts down visibly: the bar turns warning and each second rolls in.
  const lastMinute = now !== null && to - now > 0 && to - now <= 60;
  return (
    <ProgressBar
      aria-label={label}
      color={lastMinute ? "warning" : "accent"}
      maxValue={to - from}
      size={size}
      value={to - from - elapsed}
      valueLabel={valueLabel}
      className="w-full"
    >
      <Label className="text-sm text-muted">{label}</Label>
      <ProgressBar.Output className="text-sm font-medium tabular-nums">
        {lastMinute ? <LiveValue text={valueLabel} tone="quiet" value={to - now} /> : valueLabel}
      </ProgressBar.Output>
      <ProgressBar.Track>
        <ProgressBar.Fill />
      </ProgressBar.Track>
    </ProgressBar>
  );
}

/** "Updated hh:mm", shown only when the price is more than two minutes old. */
export function StaleNote({ updatedAt }: { updatedAt: number | null }) {
  const now = useNow();
  if (now === null || updatedAt === null || !isStale(updatedAt, now)) return null;
  return (
    <Chip color="warning" size="sm" variant="soft">
      <Clock aria-hidden className="size-4" />
      <Chip.Label className="tabular-nums">
        {labels.market.updatedAt(formatClock(updatedAt))}
      </Chip.Label>
    </Chip>
  );
}
