import { docsLabels } from "@/data/docs-labels";

const t = docsLabels.result;
const TARGET_Y = 40;

type Candle = { x: number; high: number; low: number; top: number; bottom: number };

/** Context candles sit below the target in both pictures. */
const context: Candle[] = [
  { x: 22, high: 60, low: 82, top: 66, bottom: 78 },
  { x: 52, high: 54, low: 76, top: 60, bottom: 72 },
];

/** The candle that matters. Smaller y is higher on the chart. */
const focus: Record<"counts" | "wick", Candle> = {
  wick: { x: 96, high: 20, low: 70, top: 50, bottom: 64 },
  counts: { x: 96, high: 22, low: 56, top: 30, bottom: 48 },
};

function CandleShape({ c, className }: { c: Candle; className: string }) {
  return (
    <g className={className}>
      <line className="stroke-current" strokeWidth="2" x1={c.x} x2={c.x} y1={c.high} y2={c.low} />
      <rect
        className="fill-current stroke-current"
        height={c.bottom - c.top}
        rx="1.5"
        strokeWidth="1"
        width="14"
        x={c.x - 7}
        y={c.top}
      />
    </g>
  );
}

/** A 1-minute candle against the target line: only a close at or above it counts. */
export function CandlePicture({ kind }: { kind: "counts" | "wick" }) {
  const counts = kind === "counts";
  return (
    <svg
      aria-label={t.candleCase(counts)}
      className="h-auto w-full"
      role="img"
      viewBox="0 0 130 100"
    >
      <rect className="fill-warning/10" height={TARGET_Y} width="130" x="0" y="0" />
      <line
        className="stroke-foreground/60"
        strokeDasharray="5 4"
        strokeWidth="1.5"
        x1="0"
        x2="130"
        y1={TARGET_Y}
        y2={TARGET_Y}
      />
      {context.map((c) => (
        <CandleShape c={c} className="text-muted" key={c.x} />
      ))}
      <CandleShape c={focus[kind]} className={counts ? "text-success" : "text-danger"} />
      <text className="fill-foreground" fontSize="11" x="4" y={TARGET_Y - 5}>
        {t.svgTarget}
      </text>
    </svg>
  );
}

type Bar = { x: number; h: number; last?: boolean };

const BAR_HEIGHT = 44;

function Bars({ bars }: { bars: Bar[] }) {
  return bars.map((b) => (
    <rect
      className={b.last ? "fill-accent" : "fill-foreground/30"}
      height={b.h}
      key={b.x}
      rx="1.5"
      width="7"
      x={b.x}
      y={BAR_HEIGHT - b.h}
    />
  ));
}

const heights = [14, 22, 18, 26, 16, 24, 20, 28, 18, 24, 16, 22];

/** Twelve minutes of candles; the last five are the ones that set the settle price. */
export function SettleBars() {
  const bars = heights.map((h, i) => ({ x: i * 11, h, last: i >= heights.length - 5 }));
  return (
    <svg aria-label={t.barsLabel} className="h-auto w-full" role="img" viewBox="0 0 132 44">
      <Bars bars={bars} />
    </svg>
  );
}

const beforeGap: Bar[] = [
  { x: 0, h: 18 },
  { x: 11, h: 24 },
  { x: 22, h: 16 },
];
const afterGap: Bar[] = [
  { x: 110, h: 22 },
  { x: 121, h: 18 },
];

/** The same bars with a gap of ten minutes or more in the middle. */
export function GapBars() {
  return (
    <svg aria-label={t.gapBarsLabel} className="h-auto w-full" role="img" viewBox="0 0 132 44">
      <Bars bars={beforeGap} />
      <rect
        className="fill-none stroke-warning"
        height="32"
        rx="3"
        strokeDasharray="4 3"
        strokeWidth="1.5"
        width="64"
        x="36"
        y="8"
      />
      <text className="fill-foreground" fontSize="11" textAnchor="middle" x="68" y="28">
        {t.gapLabel}
      </text>
      <Bars bars={afterGap} />
    </svg>
  );
}
