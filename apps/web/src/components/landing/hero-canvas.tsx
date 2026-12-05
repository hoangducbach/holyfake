"use client";

import { useEffect, useRef } from "react";
import { landingLabels } from "@/data/landing-labels";
import { startHeroScene } from "./hero-scene";

/**
 * The hero's decorative canvas. It fills its parent section and draws the chart into the element
 * marked `data-hero-stage`, so the HTML decides where the chart sits at every width.
 */
export function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.parentElement;
    const stage = section?.querySelector<HTMLElement>("[data-hero-stage]");
    if (!canvas || !section || !stage) return;
    return startHeroScene(canvas, section, stage, landingLabels.hero.canvas);
  }, []);

  return (
    <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
  );
}
