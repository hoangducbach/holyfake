import { Chip } from "@heroui/react";
import { type LucideIcon, Minus, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { labels } from "@/data/labels";
import type { Pick } from "@/data/types";

type Color = "default" | "success" | "danger" | "warning";

/** The one outcome mapping every screen shares (MASTER.md, "Outcome colours"). */
type Style = {
  color: Color;
  Icon: LucideIcon;
  text: string;
  /** A filled badge in the outcome colour, for a settled result. */
  solid: string;
  /** A tinted card edge and surface, for a settled result. */
  tint: string;
};

export const outcomeStyle: Record<Pick, Style> = {
  miss: {
    color: "default",
    Icon: Minus,
    text: "text-muted",
    solid: "bg-default text-default-foreground",
    tint: "border-border bg-surface-secondary",
  },
  hold: {
    color: "success",
    Icon: TrendingUp,
    text: "text-success",
    solid: "bg-success text-success-foreground",
    tint: "border-success/40 bg-success/10",
  },
  fake: {
    color: "danger",
    Icon: TrendingDown,
    text: "text-danger",
    solid: "bg-danger text-danger-foreground",
    tint: "border-danger/40 bg-danger/10",
  },
  touch: {
    color: "warning",
    Icon: Zap,
    text: "text-warning",
    solid: "bg-warning text-warning-foreground",
    tint: "border-warning/40 bg-warning/10",
  },
};

/** A settled result, loud: the outcome icon in a filled badge beside its name. */
export function OutcomeResult({ pick, size = "md" }: { pick: Pick; size?: "md" | "lg" }) {
  const { Icon, solid } = outcomeStyle[pick];
  const lg = size === "lg";
  return (
    <span className="flex items-center gap-3">
      <span
        className={`flex shrink-0 items-center justify-center rounded-full ${solid} ${lg ? "size-14" : "size-10"}`}
      >
        <Icon aria-hidden className={lg ? "size-7" : "size-5"} />
      </span>
      <span className={`font-semibold ${lg ? "text-3xl sm:text-5xl" : "text-2xl"}`}>
        {labels.outcome.name(pick)}
      </span>
    </span>
  );
}

export function OutcomeIcon({ pick, className = "size-4" }: { pick: Pick; className?: string }) {
  const { Icon, text } = outcomeStyle[pick];
  return <Icon aria-hidden className={`${className} shrink-0 ${text}`} />;
}

export function OutcomeChip({
  pick,
  size = "md",
  variant = "soft",
}: {
  pick: Pick;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary" | "tertiary" | "soft";
}) {
  const { color, Icon } = outcomeStyle[pick];
  return (
    <Chip color={color} size={size} variant={variant}>
      <Icon aria-hidden className={size === "lg" ? "size-5" : "size-4"} />
      <Chip.Label>{labels.outcome.name(pick)}</Chip.Label>
    </Chip>
  );
}
