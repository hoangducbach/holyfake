import { buttonVariants, Chip } from "@heroui/react";
import { ArrowRight } from "lucide-react";
import NextLink from "next/link";
import { landingLabels } from "@/data/landing-labels";
import { HeroCanvas } from "./hero-canvas";
import { SolanaMark } from "./marks";
import { tone } from "./palette";
import { appHref } from "@/lib/routes";

const { hero } = landingLabels;

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      <HeroCanvas />
      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-10 pb-20 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:pt-20 lg:pb-28">
        <div className="flex flex-col items-start gap-6">
          <Chip size="lg" variant="secondary">
            <SolanaMark className="size-4" />
            <Chip.Label>{hero.badge}</Chip.Label>
          </Chip>
          <h1
            className="text-5xl leading-[0.95] font-semibold tracking-tight sm:text-7xl"
            id="hero-title"
          >
            <span className={`block ${tone.greenInk}`}>{hero.titleHoly}</span>
            <span className={`block ${tone.redInk}`}>{hero.titleFake}</span>
          </h1>
          <p className={`max-w-md text-lg sm:text-xl ${tone.mutedInk}`}>{hero.sub}</p>
          <div className="flex flex-wrap gap-3">
            <NextLink className={buttonVariants({ variant: "primary", size: "lg" })} href={appHref()}>
              {hero.primary}
              <ArrowRight aria-hidden className="size-5" />
            </NextLink>
            <NextLink className={buttonVariants({ variant: "secondary", size: "lg" })} href="/docs">
              {hero.secondary}
            </NextLink>
          </div>
          <p className={`text-sm ${tone.mutedInk}`}>{hero.note}</p>
        </div>
        {/* The canvas draws the chart into this box; the box only reserves the space. */}
        <div
          className="mx-auto my-6 aspect-[5/4] w-[78%] max-w-xl sm:aspect-[4/3] lg:w-[82%]"
          data-hero-stage
        >
          <p className="sr-only">{hero.chartText}</p>
        </div>
      </div>
    </section>
  );
}
