/**
 * The motion vocabulary. Every animation takes its timing from here, so the app moves with one
 * rhythm. Motion explains a change (a price moved, a market touched, a trade landed); it never
 * decorates. Reduced motion is honoured once, by the MotionConfig in app/providers.tsx: with it,
 * transforms and layout moves are dropped and only opacity and colour change.
 */

/** Seconds. UI feedback stays within 0.12–0.32; `hero` is kept for Touched and the result. */
export const duration = {
  exit: 0.12,
  fast: 0.16,
  base: 0.24,
  slow: 0.32,
  hero: 0.48,
} as const;

/** Decelerate when arriving, accelerate when leaving. */
export const ease = {
  out: [0.22, 1, 0.36, 1],
  in: [0.4, 0, 1, 1],
} as const;

/** Springs for things that pop into place. `pop` overshoots a little; keep it for hero moments. */
export const spring = {
  settle: { type: "spring", visualDuration: duration.slow, bounce: 0 },
  pop: { type: "spring", visualDuration: duration.hero, bounce: 0.35 },
} as const;

export const enter = { duration: duration.base, ease: ease.out } as const;
export const exit = { duration: duration.exit, ease: ease.in } as const;

/** How far content travels as it arrives, in px. Small: it says "new", not "look at me". */
export const OFFSET = 6;

/** A changed value keeps its tint this long, then fades over `duration.slow`. */
export const HIGHLIGHT_HOLD = 0.3;

const STAGGER = 0.04;
const STAGGER_MAX = 8;

/** Delay for the nth item of a list entering. Capped, so a long list never takes long to show. */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), STAGGER_MAX) * STAGGER;
}

export type Change = "none" | "up" | "down" | "changed";

export type Shown = { text: string; value?: number | null };

/**
 * What happened to a displayed value. Only the text a person sees counts: a value whose rounding
 * hides the change has not changed. Direction needs a number on both sides.
 */
export function valueChange(prev: Shown, next: Shown): Change {
  if (prev.text === next.text) return "none";
  const a = prev.value;
  const b = next.value;
  if (a == null || b == null || a === b || !Number.isFinite(a) || !Number.isFinite(b)) {
    return "changed";
  }
  return b > a ? "up" : "down";
}

/**
 * A trade that arrives live is the one moment that earns a big entrance: the row drops in with an
 * overshooting spring and its outcome colour flashes across it, then fades. Under a second in all.
 */
export const dropSpring = { type: "spring", visualDuration: duration.hero, bounce: 0.5 } as const;

/** How far a live row falls from, in px. */
export const DROP_OFFSET = 28;

/** The flash starts at this opacity and fades out over `FLASH_SECONDS`. */
export const FLASH_OPACITY = 0.35;
export const FLASH_SECONDS = 0.8;

/** The "New" mark on the card header stays this long, in ms. */
export const NEW_MARK_MS = 2400;
