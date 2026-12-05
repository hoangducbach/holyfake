import { buttonVariants } from "@heroui/react";
import { ArrowRight } from "lucide-react";
import NextLink from "next/link";
import { landingLabels } from "@/data/landing-labels";
import { SolanaMark } from "./marks";
import { Reveal } from "./reveal";
import { appHref } from "@/lib/routes";

const { cta } = landingLabels;

export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
      <Reveal>
        <div className="flex flex-col items-center gap-6 rounded-3xl border border-accent/40 bg-accent/10 px-6 py-14 text-center">
          <SolanaMark className="size-12" />
          <h2 className="text-3xl font-semibold tracking-tight sm:text-5xl" id="cta-title">
            {cta.title}
          </h2>
          <div className="flex flex-wrap justify-center gap-3">
            <NextLink className={buttonVariants({ variant: "primary", size: "lg" })} href={appHref()}>
              {cta.primary}
              <ArrowRight aria-hidden className="size-5" />
            </NextLink>
            <NextLink className={buttonVariants({ variant: "secondary", size: "lg" })} href="/docs">
              {cta.secondary}
            </NextLink>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
