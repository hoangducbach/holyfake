"use client";

import { Button, buttonVariants, Card, EmptyState } from "@heroui/react";
import { TriangleAlert } from "lucide-react";
import NextLink from "next/link";
import { useEffect } from "react";
import { labels } from "@/data/labels";
import { appHref } from "@/lib/routes";

/**
 * When one part of a page fails, the header and footer stay and this takes the page's place, so
 * the person can try again or go back to the markets instead of reloading the whole app.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Card>
      <EmptyState className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <TriangleAlert aria-hidden className="size-8 text-warning" />
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-foreground">{labels.pageError.title}</h1>
          <p className="text-base text-muted">{labels.pageError.body}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="lg" variant="primary" onPress={retry}>
            {labels.pageError.tryAgain}
          </Button>
          <NextLink className={buttonVariants({ variant: "secondary", size: "lg" })} href={appHref()}>
            {labels.market.backToMarkets}
          </NextLink>
        </div>
      </EmptyState>
    </Card>
  );
}
