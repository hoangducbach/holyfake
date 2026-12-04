import { Avatar, Chip } from "@heroui/react";
import { CircleAlert, CircleCheck, CircleDot, Hourglass, Target, Undo2, Zap } from "lucide-react";
import { labels } from "@/data/labels";
import type { Market, MarketState, Token } from "@/data/types";
import { targetParts } from "@/lib/market";

export function TokenAvatar({ token, size = "md" }: { token: Token; size?: "sm" | "md" | "lg" }) {
  return (
    <Avatar size={size}>
      {token.imageUrl ? <Avatar.Image alt="" src={token.imageUrl} /> : null}
      <Avatar.Fallback>{token.symbol.slice(0, 2).toUpperCase()}</Avatar.Fallback>
    </Avatar>
  );
}

export function TargetChip({ market, size = "md" }: { market: Market; size?: "sm" | "md" | "lg" }) {
  const { kLevel, duration } = targetParts(market);
  return (
    <Chip size={size} variant="secondary">
      <Target aria-hidden className="size-4" />
      <Chip.Label className="tabular-nums">{labels.market.target(kLevel, duration)}</Chip.Label>
    </Chip>
  );
}

const stateStyle: Record<
  MarketState,
  { color: "default" | "accent" | "warning"; Icon: typeof CircleDot }
> = {
  open: { color: "accent", Icon: CircleDot },
  closed: { color: "default", Icon: Hourglass },
  proposed: { color: "default", Icon: Hourglass },
  finalized: { color: "default", Icon: CircleCheck },
  under_review: { color: "warning", Icon: CircleAlert },
  voided: { color: "default", Icon: Undo2 },
};

export function StateChip({ state, size = "md" }: { state: MarketState; size?: "sm" | "md" }) {
  const { color, Icon } = stateStyle[state];
  return (
    <Chip color={color} size={size} variant="soft">
      <Icon aria-hidden className="size-4" />
      <Chip.Label>{labels.state[state]}</Chip.Label>
    </Chip>
  );
}

export function TouchedChip({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <Chip color="warning" size={size} variant="soft">
      <Zap aria-hidden className="size-4" />
      <Chip.Label>{labels.market.touched}</Chip.Label>
    </Chip>
  );
}
