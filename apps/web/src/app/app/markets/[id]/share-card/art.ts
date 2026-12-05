import { readFile } from "node:fs/promises";
import type { Outcome } from "@/data/types";

/**
 * The one place outside the chart with literal colours: next/og renders with Satori, which cannot
 * read CSS variables or Tailwind classes. These are the dark theme's tokens from globals.css,
 * converted from oklch to sRGB. Keep them in step with that file.
 */
export const theme = {
  background: "#040604",
  surface: "#141b12",
  border: "#262a26",
  foreground: "#f9fef8",
  muted: "#9aa398",
  accent: "#30b200",
  danger: "#da3560",
  dangerForeground: "#fcfcfc",
  success: "#65c334",
  successForeground: "#171916",
  neutral: "#252924",
} as const;

/** The outcome colours and icons of MASTER.md section 2, drawn as the lucide icons' paths. */
export const resultStyle: Record<Outcome, { background: string; color: string; icon: string[] }> = {
  fake: {
    background: theme.danger,
    color: theme.dangerForeground,
    icon: ["M16 17h6v-6", "m22 17-8.5-8.5-5 5L2 7"],
  },
  hold: {
    background: theme.success,
    color: theme.successForeground,
    icon: ["M16 7h6v6", "m22 7-8.5 8.5-5-5L2 17"],
  },
  miss: { background: theme.neutral, color: theme.foreground, icon: ["M5 12h14"] },
};

export const SIZE = { width: 1200, height: 630 } as const;
export const PADDING = 56;

const readFont = (name: string) => readFile(new URL(`./fonts/${name}`, import.meta.url));
let fonts: Promise<[Buffer, Buffer]> | undefined;

/** Fredoka 500 and 700 in the shape ImageResponse takes. Read from disk once per process. */
export async function cardFonts() {
  fonts ??= Promise.all([readFont("Fredoka-500.ttf"), readFont("Fredoka-700.ttf")]);
  const [regular, bold] = await fonts;
  return [
    { name: "Fredoka", data: regular, weight: 500 as const, style: "normal" as const },
    { name: "Fredoka", data: bold, weight: 700 as const, style: "normal" as const },
  ];
}
