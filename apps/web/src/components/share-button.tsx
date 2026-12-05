"use client";

import { Button, buttonVariants } from "@heroui/react";
import { Download, Share2 } from "lucide-react";
import { useState } from "react";
import { labels } from "@/data/labels";
import type { Market } from "@/data/types";
import { formatUsdcExact } from "@/lib/amounts";
import { formatDuration, formatKLevel, formatPercent } from "@/lib/format";
import {
  closingOdds,
  displaySymbol,
  finalOutcome,
  shareDraft,
  shareImagePath,
  shareMarketPath,
  siteOrigin,
  xIntentUrl,
} from "@/lib/share-card";
import { ResponsiveDialog } from "./responsive-dialog";

/**
 * Opens a preview of the share card for a market the person won, with "Save image" and
 * "Share on X". `amount` is what the claim pays or paid, micro-USDC; null leaves it off the card.
 * Draws nothing until the market's result is final, because the image only exists for a final one.
 */
export function ShareButton({
  market,
  amount,
  fullWidth = false,
}: {
  market: Market;
  amount: bigint | null;
  fullWidth?: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const outcome = finalOutcome(market, Math.floor(Date.now() / 1000));
  if (outcome === null) return null;

  const symbol = displaySymbol(market.token.symbol, market.token.address);
  const target = labels.market.target(
    formatKLevel(market.kBps),
    formatDuration(market.durationSec),
  );
  const odds = closingOdds(market, outcome);
  const imagePath = shareImagePath(market.id, amount);

  const intent = () =>
    xIntentUrl(
      shareDraft({
        outcome,
        symbol,
        kBps: market.kBps,
        durationSec: market.durationSec,
        odds,
      }),
      `${siteOrigin(process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL)}${shareMarketPath(market.id, amount)}`,
    );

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
              className={buttonVariants({ variant: "secondary", size: "lg" })}
              download={`holyfake-${symbol}.png`}
              href={imagePath}
            >
              <Download aria-hidden className="size-4" />
              {labels.share.saveImage}
            </a>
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
          alt={labels.share.imageAlt(
            labels.outcome.name(outcome),
            symbol,
            target,
            odds === null ? null : formatPercent(odds),
            amount === null ? null : formatUsdcExact(amount),
          )}
          className="aspect-1200/630 w-full"
          height={630}
          src={imagePath}
          width={1200}
        />
      </ResponsiveDialog>
    </>
  );
}
