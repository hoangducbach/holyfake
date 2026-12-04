"use client";

import { Avatar, Chip } from "@heroui/react";
import { CircleAlert, CircleCheck, CircleDot, Hourglass, Target, Undo2, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { labels } from "@/data/labels";
import type { Market, MarketState, Token } from "@/data/types";
import { targetParts } from "@/lib/market";
import { duration, ease, exit, spring } from "@/lib/motion";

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
      <Chip.Label className="[.light_&]:text-foreground">{labels.state[state]}</Chip.Label>
    </Chip>
  );
}

/**
 * "Touched", once the price has reached the target. The one live moment that earns emphasis: when it
 * happens while the page is open, the chip pops in and a ring spreads from it once. A market that
 * was already touched when the page loaded shows it still.
 */
export function TouchedChip({ touched, size = "md" }: { touched: boolean; size?: "sm" | "md" }) {
  return (
    <AnimatePresence initial={false}>
      {touched ? (
        <motion.span
          key="touched"
          animate={{ opacity: 1, scale: 1 }}
          className="relative inline-flex"
          exit={{ opacity: 0, transition: exit }}
          initial={{ opacity: 0, scale: 0.6 }}
          transition={spring.pop}
        >
          <motion.span
            aria-hidden
            animate={{ opacity: 0, scale: 1.6 }}
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-warning"
            initial={{ opacity: 0.9, scale: 1 }}
            transition={{ duration: duration.hero, ease: ease.out }}
          />
          <Chip color="warning" size={size} variant="soft">
            <Zap aria-hidden className="size-4" />
            <Chip.Label>{labels.market.touched}</Chip.Label>
          </Chip>
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}
