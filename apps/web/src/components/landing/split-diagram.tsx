"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { duration, ease, spring, staggerDelay } from "@/lib/motion";

const HEIGHT = 144;
const WIDTH = 56;

/**
 * One thing splitting into parts: a coin on the left, lines that draw themselves out to each part
 * on the right the first time it scrolls into view. The parts sit at the centres the lines aim for.
 */
export function SplitDiagram({
  source,
  sourceClass,
  lineClass,
  parts,
}: {
  source: string;
  sourceClass: string;
  lineClass: string;
  parts: { key: string; node: ReactNode }[];
}) {
  const n = parts.length;
  const mid = HEIGHT / 2;
  return (
    <div className="flex items-center gap-2">
      <motion.div
        className={`flex size-20 shrink-0 items-center justify-center rounded-full border-4 p-2 text-center text-sm leading-tight font-semibold ${sourceClass}`}
        initial={{ scale: 0.6, opacity: 0 }}
        transition={spring.pop}
        viewport={{ once: true }}
        whileInView={{ scale: 1, opacity: 1 }}
      >
        {source}
      </motion.div>
      <svg
        aria-hidden
        className="shrink-0"
        fill="none"
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width={WIDTH}
      >
        {parts.map((part, i) => {
          const y = ((2 * i + 1) / (2 * n)) * HEIGHT;
          return (
            <motion.path
              key={part.key}
              className={lineClass}
              d={`M0 ${mid} C ${WIDTH / 2} ${mid}, ${WIDTH / 2} ${y}, ${WIDTH} ${y}`}
              initial={{ pathLength: 0 }}
              strokeLinecap="round"
              strokeWidth="3"
              transition={{
                duration: duration.hero,
                ease: ease.out,
                delay: duration.base + staggerDelay(i),
              }}
              viewport={{ once: true }}
              whileInView={{ pathLength: 1 }}
            />
          );
        })}
      </svg>
      <ul className="flex min-w-0 flex-1 flex-col justify-around" style={{ height: HEIGHT }}>
        {parts.map((part, i) => (
          <motion.li
            key={part.key}
            className="flex"
            initial={{ opacity: 0, x: -12 }}
            transition={{ ...spring.pop, delay: duration.hero + staggerDelay(i) * 2 }}
            viewport={{ once: true }}
            whileInView={{ opacity: 1, x: 0 }}
          >
            {part.node}
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
