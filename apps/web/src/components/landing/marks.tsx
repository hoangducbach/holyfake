/**
 * Small original marks drawn for this page. The Solana mark is a simple three-bar drawing, not the
 * official logo file; swap in the official file under public/landing/sponsors when there is one.
 */

/** Three slanted bars: the top and bottom lean one way, the middle the other. */
export function SolanaMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg aria-hidden className={className} fill="none" viewBox="0 0 32 32">
      <path className="fill-(--hf-teal)" d="M8 5h20l-4 5H4z" />
      <path
        className="fill-[color-mix(in_oklch,var(--hf-teal),var(--hf-violet))]"
        d="M4 13.5h20l4 5H8z"
      />
      <path className="fill-(--hf-violet)" d="M8 22h20l-4 5H4z" />
    </svg>
  );
}

/** A tiny price path for an outcome: flat below the target, up and staying, or up then down. */
export function OutcomePath({
  shape,
  className = "h-12 w-full",
}: {
  shape: "miss" | "hold" | "fake";
  className?: string;
}) {
  const d = {
    miss: "M2 38 L14 34 L24 37 L36 30 L48 33 L60 28 L72 31 L86 27 L98 30",
    hold: "M2 40 L14 36 L24 38 L36 26 L46 12 L58 8 L70 11 L84 6 L98 9",
    fake: "M2 40 L14 36 L24 38 L36 26 L46 10 L58 8 L68 20 L82 32 L98 36",
  }[shape];
  const stroke = {
    miss: "stroke-muted",
    hold: "stroke-success",
    fake: "stroke-danger",
  }[shape];
  return (
    <svg
      aria-hidden
      className={className}
      fill="none"
      preserveAspectRatio="none"
      viewBox="0 0 100 44"
    >
      <line
        className="stroke-warning"
        strokeDasharray="3 3"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
        x1="0"
        x2="100"
        y1="16"
        y2="16"
      />
      <path
        className={stroke}
        d={d}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
