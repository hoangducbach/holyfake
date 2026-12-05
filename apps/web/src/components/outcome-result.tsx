"use client";

import { motion } from "motion/react";
import { labels } from "@/data/labels";
import type { Pick } from "@/data/types";
import { duration, ease, spring } from "@/lib/motion";
import { outcomeStyle } from "./outcome";

/** Where each outcome's icon comes from: Real pump rises, Fake pump falls, the others grow. */
const iconFrom: Record<Pick, { x?: number; y?: number; scale?: number; scaleX?: number }> = {
  miss: { scaleX: 0 },
  hold: { x: -6, y: 10 },
  fake: { x: -6, y: -10 },
  touch: { scale: 0 },
};

/**
 * A settled result, loud: the outcome icon in a filled badge beside its name. It arrives in three
 * beats: the badge pops, the icon moves the way the price did, the name slides in. The large size
 * adds one ring that spreads from the badge and fades.
 */
export function OutcomeResult({ pick, size = "md" }: { pick: Pick; size?: "md" | "lg" }) {
  const { Icon, solid } = outcomeStyle[pick];
  const lg = size === "lg";
  return (
    <span className="flex items-center gap-3">
      <span className="relative flex shrink-0">
        {lg ? (
          <motion.span
            aria-hidden
            animate={{ opacity: 0, scale: 2 }}
            className={`absolute inset-0 rounded-full ${solid}`}
            initial={{ opacity: 0.5, scale: 1 }}
            transition={{ delay: duration.base, duration: duration.hero * 2, ease: ease.out }}
          />
        ) : null}
        <motion.span
          animate={{ rotate: 0, scale: 1 }}
          className={`relative flex items-center justify-center rounded-full ${solid} ${lg ? "size-14" : "size-10"}`}
          initial={{ rotate: -30, scale: 0 }}
          transition={spring.pop}
        >
          <motion.span
            animate={{ opacity: 1, scale: 1, scaleX: 1, x: 0, y: 0 }}
            className="flex"
            initial={{ opacity: 0, ...iconFrom[pick] }}
            transition={{ ...spring.pop, delay: duration.fast }}
          >
            <Icon aria-hidden className={lg ? "size-7" : "size-5"} />
          </motion.span>
        </motion.span>
      </span>
      <motion.span
        animate={{ opacity: 1, x: 0 }}
        className={`font-semibold ${lg ? "text-3xl sm:text-5xl" : "text-2xl"}`}
        initial={{ opacity: 0, x: -12 }}
        transition={{ delay: duration.fast, duration: duration.hero, ease: ease.out }}
      >
        {labels.outcome.name(pick)}
      </motion.span>
    </span>
  );
}
