/**
 * The landing page's extra colours, defined once. Green stays the accent; violet and teal come from
 * the Solana world and sit beside it. The two "ink" colours are the outcome colours tuned for text:
 * the theme's success and danger are too light on the light background for 4.5:1.
 *
 * Scoped to `.hf-landing`, so nothing here leaks into the app. The canvas reads the same variables.
 */
export const landingCss = `
.hf-landing {
  --hf-violet: oklch(50% 0.22 300);
  --hf-teal: oklch(50% 0.1 185);
  --hf-green-ink: oklch(48% 0.15 142);
  --hf-red-ink: oklch(52% 0.2 15);
  --hf-muted-ink: oklch(48% 0.02 140);
}
:is(.dark, [data-theme="dark"]) .hf-landing {
  --hf-violet: oklch(74% 0.16 300);
  --hf-teal: oklch(84% 0.13 178);
  --hf-green-ink: var(--success);
  --hf-red-ink: oklch(72% 0.17 12);
  --hf-muted-ink: var(--muted);
}
@keyframes hf-ticker {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
.hf-ticker {
  animation: hf-ticker 40s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .hf-ticker { animation: none; }
}
`;

/** Tailwind classes for the extra colours. Components use these, never raw values. */
export const tone = {
  violetText: "text-(--hf-violet)",
  tealText: "text-(--hf-teal)",
  greenInk: "text-(--hf-green-ink)",
  redInk: "text-(--hf-red-ink)",
  /** Secondary text: the theme's muted, darkened on light backgrounds to reach 4.5:1. */
  mutedInk: "text-(--hf-muted-ink)",
  violetSoft: "bg-(--hf-violet)/15",
  tealSoft: "bg-(--hf-teal)/15",
  violetBorder: "border-(--hf-violet)/40",
  tealBorder: "border-(--hf-teal)/40",
} as const;

/** CSS variable names the hero canvas reads at runtime. */
export const canvasVars = {
  violet: "--hf-violet",
  teal: "--hf-teal",
} as const;
