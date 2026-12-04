"use client";

import { buttonVariants } from "@heroui/react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { labels } from "@/data/labels";

const items = [
  {
    href: "/",
    label: labels.shell.markets,
    match: (p: string) => p === "/" || p.startsWith("/markets"),
  },
  {
    href: "/positions",
    label: labels.shell.positions,
    match: (p: string) => p.startsWith("/positions"),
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
