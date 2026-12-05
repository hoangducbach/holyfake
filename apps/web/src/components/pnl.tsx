import { Skeleton } from "@heroui/react";
import { labels } from "@/data/labels";
import { formatPnlPercent, formatSignedUsdc, type Pnl } from "@/lib/pnl";
import type { MarketBasis } from "@/lib/use-wallet-basis";

/** Gain in `success`, loss in `danger`, even in `muted`. The sign always says it too. */
function tone(amount: bigint): string {
  if (amount > 0n) return "text-success";
  if (amount < 0n) return "text-danger";
  return "text-muted";
}

/**
 * A position's PnL: "+$1.96" over "+48.5%". A dash, with a screen-reader note, when it cannot
 * be worked out exactly; a placeholder while the trades load.
 */
export function PnlValue({
  pnl,
  basis,
  align = "start",
}: {
  pnl: Pnl | null;
  basis: MarketBasis | undefined;
  align?: "start" | "end";
}) {
  const alignClass = align === "end" ? "items-end text-right" : "items-start";
  if (pnl) {
    const percent = formatPnlPercent(pnl);
    return (
      <span className={`flex flex-col font-medium tabular-nums ${alignClass} ${tone(pnl.amount)}`}>
        <span>{formatSignedUsdc(pnl.amount)}</span>
        {percent ? <span className="text-sm">{percent}</span> : null}
      </span>
    );
  }
  if (basis === "loading") {
    return (
      <span className={`flex flex-col ${alignClass}`}>
        <Skeleton className="h-5 w-16 rounded-md" />
        <span className="sr-only">{labels.pnl.loading}</span>
      </span>
    );
  }
  return (
    <span className={`flex flex-col text-muted ${alignClass}`}>
      <span aria-hidden>—</span>
      <span className="sr-only">{labels.pnl.unavailable}</span>
    </span>
  );
}
