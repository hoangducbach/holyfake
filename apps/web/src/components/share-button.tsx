"use client";

import { Button, buttonVariants } from "@heroui/react";
import { Share2 } from "lucide-react";
import { useState } from "react";
import { labels } from "@/data/labels";
import type { Market } from "@/data/types";
import { formatUsdcExact } from "@/lib/amounts";
import { formatKLevel, formatPercent } from "@/lib/format";
import { shareCardQuery } from "@/lib/share-card";
import { ResponsiveDialog } from "./responsive-dialog";

/** Opens a preview of the share card for a won Fake pump position, with a "Share on X" link. */
export function ShareButton({
  market,
  amount,
  fullWidth = false,
}: {
  market: Market;
  /** What the win pays, micro-USDC. */
  amount: bigint;
  fullWidth?: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const symbol = market.token.symbol;
  const kLevel = formatKLevel(market.kBps);
  // The market's own odds for Fake pump when it closed.
  const odds = formatPercent(market.prices.fake);
  const won = formatUsdcExact(amount);
  const query = shareCardQuery({
    symbol,
    kBps: market.kBps,
    durationSec: market.durationSec,
    odds: Number(market.prices.fake),
    won: amount,
  });

  const intent = () => {
    const url = `${window.location.origin}/markets/${market.id}`;
    const params = new URLSearchParams({ text: labels.share.postText(symbol, kLevel, odds), url });
    return `https://x.com/intent/tweet?${params.toString()}`;
  };

  return (
    <>
      <Button fullWidth={fullWidth} size="lg" variant="secondary" onPress={() => setOpen(true)}>
        <Share2 aria-hidden className="size-4" />
        {labels.share.open}
      </Button>
      <ResponsiveDialog
        footer={
          <>
            <Button size="lg" slot="close" variant="tertiary">
              {labels.share.close}
            </Button>
            <a
              className={buttonVariants({ variant: "primary", size: "lg" })}
              href={isOpen ? intent() : undefined}
              rel="noopener noreferrer"
              target="_blank"
            >
              {labels.share.shareOnX}
            </a>
          </>
        }
        heading={labels.share.title}
        isOpen={isOpen}
        onOpenChange={setOpen}
      >
        {/* biome-ignore lint/performance/noImgElement: a generated next/og image; next/image adds nothing here */}
        <img
          alt={labels.share.imageAlt(symbol, kLevel, odds, won)}
          className="aspect-1200/630 w-full"
          height={630}
          src={`/markets/${market.id}/share-card?${query}`}
          width={1200}
        />
      </ResponsiveDialog>
    </>
  );
}
