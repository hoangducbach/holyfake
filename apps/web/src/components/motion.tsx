"use client";

import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useState } from "react";
import {
  type Change,
  duration,
  ease,
  enter,
  exit,
  HIGHLIGHT_HOLD,
  OFFSET,
  valueChange,
} from "@/lib/motion";

/**
 * Reduced motion, in one place: with `prefers-reduced-motion`, Motion drops every transform and
 * layout animation and keeps opacity and colour, so a change is a plain fade, never a movement.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={enter}>
      {children}
    </MotionConfig>
  );
}

/**
 * How a changed value is tinted. `trend`: up is success, down is danger (prices, balances).
 * `inverse`: up is danger (the dump chance). `quiet`: no tint (quotes, countdowns).
 * `attention`: warning whatever the direction (a re-quote the person must read).
 */
export type Tone = "trend" | "inverse" | "quiet" | "attention";

const tint = (tone: Tone, change: Change): string | null => {
  if (tone === "attention") return "bg-warning";
  if (tone === "quiet" || (change !== "up" && change !== "down")) return null;
  return (change === "up") === (tone === "trend") ? "bg-success" : "bg-danger";
};

/**
 * Text that animates only when what it shows changes: the new text slides in from the side the
 * number moved towards while the old one leaves, and a brief tint says which way. The first paint
 * and unchanged polls are static. The old text is lifted out of the flow, so nothing shifts.
 */
const slide = {
  arrive: (dir: number) => ({ opacity: 0, y: dir * OFFSET }),
  shown: { opacity: 1, y: 0 },
  leave: (dir: number) => ({ opacity: 0, y: -dir * OFFSET, transition: exit }),
};

export function LiveValue({
  text,
  value,
  tone = "trend",
  className = "",
}: {
  text: string;
  /** The number behind `text`, for the direction. Omit for text without one. */
  value?: number | null;
  tone?: Tone;
  className?: string;
}) {
  const [shown, setShown] = useState({ text, value, change: "none" as Change, n: 0 });
  if (shown.text !== text) {
    // Derived from the previous render, so the change is known in the same pass (no effect lag).
    setShown({ text, value, change: valueChange(shown, { text, value }), n: shown.n + 1 });
  }
  const reduced = useReducedMotion();
  // Reduced motion: the number just changes, with no slide, fade or tint to pile up.
  if (reduced) return <span className={`relative inline-flex ${className}`}>{text}</span>;
  const dir = shown.change === "down" ? -1 : 1;
  const bg = shown.n > 0 ? tint(tone, shown.change) : null;

  return (
    <span className={`relative inline-flex ${className}`}>
      <AnimatePresence initial={false}>
        {bg ? (
          <motion.span
            key={shown.n}
            aria-hidden
            animate={{ opacity: 0 }}
            className={`pointer-events-none absolute -inset-x-1 inset-y-0 rounded-md ${bg}`}
            exit={{ opacity: 0, transition: exit }}
            initial={{ opacity: 0.24 }}
            transition={{ delay: HIGHLIGHT_HOLD, duration: duration.slow, ease: ease.in }}
          />
        ) : null}
      </AnimatePresence>
      {/* `custom` reaches the leaving text too, so it leaves in the direction of this change. */}
      <AnimatePresence custom={dir} initial={false} mode="popLayout">
        <motion.span
          key={shown.n}
          animate="shown"
          className="relative"
          custom={dir}
          exit="leave"
          initial="arrive"
          transition={enter}
          variants={slide}
        >
          {shown.text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Content that stands for a state. When `id` changes, the old content leaves quickly and the new
 * one arrives; the first paint is static. Motion components inside it also stay still on first
 * paint, so a page that loads already settled does not replay its history.
 */
export function Swap({
  id,
  children,
  className,
}: {
  id: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        key={id}
        animate={{ opacity: 1, y: 0 }}
        className={className}
        exit={{ opacity: 0, transition: exit }}
        initial={{ opacity: 0, y: OFFSET }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Content that arrives after the page is up (a card that appears after a trade, a block that
 * loads from the chain) fades in; when it goes, it fades out faster than it came. Content already
 * there on the first render stays still.
 */
export function Arrive({
  show,
  children,
  className,
}: {
  show: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <motion.div
          animate={{ opacity: 1, y: 0 }}
          className={className}
          exit={{ opacity: 0, transition: exit }}
          initial={{ opacity: 0, y: OFFSET }}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
