import NextLink from "next/link";
import { labels } from "@/data/labels";
import { siteHref } from "@/lib/routes";
import { WalletButton } from "../wallet/wallet-button";
import { BrandMark } from "./brand-mark";
import { MainNav } from "./main-nav";
import { ThemeSwitch } from "./theme-switch";

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <NextLink
          className="flex items-center gap-2 rounded-md text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-focus"
          href={siteHref()}
        >
          <BrandMark />
          {labels.appName}
        </NextLink>
        <MainNav className="order-last w-full sm:order-none sm:w-auto" />
        <div className="ml-auto flex items-center gap-4">
          <ThemeSwitch />
          <WalletButton />
        </div>
      </div>
    </header>
  );
}
