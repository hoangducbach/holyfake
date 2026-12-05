"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { DROP_OFFSET, duration, ease, staggerDelay } from "@/lib/motion";

/**
 * Content that rises into place the first time it scrolls into view. `index` staggers siblings.
 * Reduced motion (MotionConfig in providers) drops the rise and keeps a plain fade.
 */
export function Reveal({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: DROP_OFFSET }}
      transition={{ duration: duration.hero, ease: ease.out, delay: staggerDelay(index) }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      whileInView={{ opacity: 1, y: 0 }}
    >
      {children}
    </motion.div>
  );
}
