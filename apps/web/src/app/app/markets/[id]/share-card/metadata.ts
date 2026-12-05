import type { Metadata } from "next";
import { labels } from "@/data/labels";
import { formatDuration, formatKLevel } from "@/lib/format";
import {
  displaySymbol,
  finalOutcome,
  parseShareAmount,
  shareImagePath,
  shareMarketPath,
  siteOrigin,
} from "@/lib/share-card";
import { fetchMarketForShare } from "./market";

/**
 * Open Graph and Twitter card tags for a market link, so a shared link unfurls as the share card.
 * Only a market with a final result gets them (the image route answers 404 for any other), and
 * `?w=` on the page URL becomes the same amount on the image. Never throws: a market page must
 * open even when the API is down.
 */
export async function shareMetadata(id: string, rawAmount: string | null): Promise<Metadata> {
  const parsed = parseShareAmount(rawAmount);
  try {
    const market = parsed && (await fetchMarketForShare(id));
    const outcome = market && finalOutcome(market, Math.floor(Date.now() / 1000));
    if (!market || !outcome) return {};

    const origin = siteOrigin(process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL);
    const title = labels.share.metaTitle(
      displaySymbol(market.token.symbol, market.token.address),
      labels.market.target(formatKLevel(market.kBps), formatDuration(market.durationSec)),
      labels.outcome.name(outcome),
    );
    const description = labels.share.metaDescription;
    const image = {
      url: `${origin}${shareImagePath(id, parsed.amount)}`,
      width: 1200,
      height: 630,
      alt: title,
    };
    return {
      openGraph: {
        type: "website",
        siteName: labels.appName,
        title,
        description,
        url: `${origin}${shareMarketPath(id, parsed.amount)}`,
        images: [image],
      },
      twitter: { card: "summary_large_image", title, description, images: [image.url] },
    };
  } catch {
    return {};
  }
}
