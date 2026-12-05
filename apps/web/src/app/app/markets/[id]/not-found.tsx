import { buttonVariants, EmptyState } from "@heroui/react";
import { SearchX } from "lucide-react";
import NextLink from "next/link";
import { labels } from "@/data/labels";
import { appHref } from "@/lib/routes";

export default function MarketNotFound() {
  return (
    <EmptyState className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <SearchX aria-hidden className="size-8 text-muted" />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-foreground">{labels.market.notFoundTitle}</h1>
        <p className="text-base text-muted">{labels.market.notFoundBody}</p>
      </div>
      <NextLink className={buttonVariants({ variant: "secondary", size: "lg" })} href={appHref()}>
        {labels.market.backToMarkets}
      </NextLink>
    </EmptyState>
  );
}
