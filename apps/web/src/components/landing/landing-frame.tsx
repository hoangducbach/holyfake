import { buttonVariants, Link } from "@heroui/react";
import NextLink from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/shell/brand-mark";
import { ThemeSwitch } from "@/components/shell/theme-switch";
import { labels } from "@/data/labels";
import { landingLabels } from "@/data/landing-labels";
import { tone } from "./palette";
import { Reveal } from "./reveal";
import { appHref } from "@/lib/routes";

const { header, footer } = landingLabels;

export function LandingHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-2 sm:gap-4 sm:px-6">
        <NextLink
          aria-label={header.home}
          className="flex min-h-11 items-center gap-2 rounded-md text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-focus"
          href="/"
        >
          <BrandMark />
          <span aria-hidden>{labels.appName}</span>
        </NextLink>
        <nav aria-label={header.nav} className="ml-auto flex items-center gap-2 sm:gap-3">
          <NextLink
            className={`${buttonVariants({ variant: "ghost", size: "lg" })} hidden sm:inline-flex`}
            href="/docs"
          >
            {header.docs}
          </NextLink>
          <ThemeSwitch />
          <NextLink className={buttonVariants({ variant: "primary", size: "lg" })} href={appHref()}>
            {header.openApp}
          </NextLink>
        </nav>
      </div>
    </header>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-border">
      <div
        className={`mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 ${tone.mutedInk}`}
      >
        <div className="flex items-center gap-3">
          <BrandMark className="size-8" />
          <span className="text-base font-semibold text-foreground">{labels.appName}</span>
          <p>{footer.network}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <NextLink className="inline-flex min-h-11 items-center hover:underline" href={appHref()}>
            {footer.app}
          </NextLink>
          <NextLink className="inline-flex min-h-11 items-center hover:underline" href="/docs">
            {footer.docs}
          </NextLink>
          <Link
            className="min-h-11 text-sm"
            href={footer.attributionHref}
            rel="noopener noreferrer"
            target="_blank"
          >
            {footer.attribution}
            <Link.Icon aria-hidden />
          </Link>
        </div>
      </div>
    </footer>
  );
}

/** A landing section: centred title, one optional line under it, then the content. */
export function Section({
  id,
  title,
  sub,
  children,
}: {
  id: string;
  title: string;
  sub?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-24"
      id={id}
    >
      <Reveal className="mx-auto mb-10 flex max-w-2xl flex-col gap-3 text-center">
        <h2 className="text-3xl font-semibold tracking-tight sm:text-5xl" id={`${id}-title`}>
          {title}
        </h2>
        {sub ? <p className={`text-lg ${tone.mutedInk}`}>{sub}</p> : null}
      </Reveal>
      {children}
    </section>
  );
}
