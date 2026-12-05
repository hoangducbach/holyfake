"use client";

import { buttonVariants } from "@heroui/react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { labels } from "@/data/labels";
import { appHref, appPath, siteHref } from "@/lib/routes";

const markets = appPath();
const marketPages = appPath("/markets");
const positions = appPath("/positions");

const items = [
  {
    href: appHref(),
    label: labels.shell.markets,
    match: (p: string) => p === markets || p.startsWith(marketPages),
  },
  {
    href: appHref("/positions"),
    label: labels.shell.positions,
    match: (p: string) => p.startsWith(positions),
  },
  {
    href: siteHref("/docs"),
    label: labels.shell.docs,
    match: (p: string) => p.startsWith("/docs"),
  },
];

export function MainNav({ className }: { className?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={labels.shell.nav} className={className}>
      <ul className="flex gap-2">
        {items.map((item) => {
          const active = item.match(pathname);
          return (
            <li key={item.href} className="flex-1 sm:flex-none">
              <NextLink
                aria-current={active ? "page" : undefined}
                className={buttonVariants({
                  variant: active ? "secondary" : "ghost",
                  size: "lg",
                  fullWidth: true,
                })}
                href={item.href}
              >
                {item.label}
              </NextLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
