import { Link } from "@heroui/react";
import { labels } from "@/data/labels";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted [.light_&]:text-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          <Logo className="h-10 w-auto" />
          <p>{labels.shell.network}</p>
        </div>
        <Link
          className="text-sm"
          href={labels.attribution.href}
          rel="noopener noreferrer"
          target="_blank"
        >
          {labels.attribution.text}
          <Link.Icon aria-hidden />
        </Link>
      </div>
    </footer>
  );
}
