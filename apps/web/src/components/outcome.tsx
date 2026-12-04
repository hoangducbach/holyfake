import { Chip } from "@heroui/react";
import { type LucideIcon, Minus, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { labels } from "@/data/labels";
import type { Pick } from "@/data/types";

type Color = "default" | "success" | "danger" | "warning";

/** The one outcome mapping every screen shares (MASTER.md, "Outcome colours"). */
export const outcomeStyle: Record<Pick, { color: Color; Icon: LucideIcon; text: string }> = {
  miss: { color: "default", Icon: Minus, text: "text-muted" },
  hold: { color: "success", Icon: TrendingUp, text: "text-success" },
  fake: { color: "danger", Icon: TrendingDown, text: "text-danger" },
  touch: { color: "warning", Icon: Zap, text: "text-warning" },
};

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
