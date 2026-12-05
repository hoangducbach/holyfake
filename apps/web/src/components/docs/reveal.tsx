"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { enter, OFFSET, staggerDelay } from "@/lib/motion";

/** Content that fades in and rises a few pixels the first time it scrolls into view. */
export function Reveal({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  /** Position in a row of siblings, for the stagger. */
  index?: number;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: OFFSET }}
      transition={{ ...enter, delay: staggerDelay(index) }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      whileInView={{ opacity: 1, y: 0 }}
    >
      {children}
    </motion.div>
  );
}
