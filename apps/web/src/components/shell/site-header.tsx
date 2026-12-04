import { Button } from "@heroui/react";
import { Wallet } from "lucide-react";
import NextLink from "next/link";
import { labels } from "@/data/labels";
import { MainNav } from "./main-nav";
import { ThemeSwitch } from "./theme-switch";

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <NextLink
          className="rounded-md text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-focus"
          href="/"
        >
          {labels.appName}
        </NextLink>
        <MainNav className="order-last w-full sm:order-none sm:w-auto" />
        <div className="ml-auto flex items-center gap-4">
          <ThemeSwitch />
          <Button size="lg" variant="primary">
            <Wallet aria-hidden className="size-4" />
            {labels.shell.connectWallet}
          </Button>
        </div>
      </div>
    </header>
  );
}
