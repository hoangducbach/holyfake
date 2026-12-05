import { docsLabels } from "@/data/docs-labels";
import type { Outcome } from "@/data/types";
import { outcomeStyle } from "../outcome";

const t = docsLabels.outcomes;

const TARGET_Y = 35;
const DEADLINE_X = 170;

/** The same start for every path, so the three pictures differ only where the outcomes differ. */
const paths: Record<Outcome, { points: string; end: [number, number]; touch?: [number, number] }> =
  {
    miss: {
      points: "10,80 30,74 50,82 70,70 90,76 110,64 130,70 150,58 170,62",
      end: [170, 62],
    },
    hold: {
      points: "10,80 30,72 50,76 70,56 90,42 108,30 126,26 148,32 170,24",
      end: [170, 24],
      touch: [108, 30],
    },
    fake: {
      points: "10,80 30,72 50,76 70,56 90,42 108,30 126,38 148,52 170,66",
      end: [170, 66],
      touch: [108, 30],
    },
  };

/** A drawn price path: a line, the target level and the deadline. */
export function PricePath({ outcome }: { outcome: Outcome }) {
  const { points, end, touch } = paths[outcome];
  return (
    <svg
      aria-label={t.pathLabel(outcome)}
      className="h-auto w-full"
      role="img"
      viewBox="0 0 200 110"
    >
      <rect className="fill-warning/10" height={TARGET_Y} width="200" x="0" y="0" />
      <line
        className="stroke-foreground/60"
        strokeDasharray="5 4"
        strokeWidth="1.5"
        x1="0"
        x2="200"
        y1={TARGET_Y}
        y2={TARGET_Y}
      />
      <line
        className="stroke-foreground/60"
        strokeWidth="1.5"
        x1={DEADLINE_X}
        x2={DEADLINE_X}
        y1="0"
        y2="92"
      />
      <polyline
        className={`fill-none stroke-current ${outcomeStyle[outcome].text}`}
        points={points}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3.5"
      />
      {touch ? (
        <circle
          className="fill-background stroke-warning"
          cx={touch[0]}
          cy={touch[1]}
          r="5"
          strokeWidth="2.5"
        />
      ) : null}
      <circle
        className={`fill-current ${outcomeStyle[outcome].text}`}
        cx={end[0]}
        cy={end[1]}
        r="4.5"
      />
      <circle className="fill-foreground" cx="10" cy="80" r="3.5" />
      <text className="fill-foreground" fontSize="11" x="8" y={TARGET_Y - 6}>
        {t.svgTarget}
      </text>
      <text className="fill-foreground" fontSize="11" x="10" y="100">
        {t.svgStart}
      </text>
      <text className="fill-foreground" fontSize="11" textAnchor="middle" x={DEADLINE_X} y="106">
        {t.svgDeadline}
      </text>
    </svg>
  );
}
