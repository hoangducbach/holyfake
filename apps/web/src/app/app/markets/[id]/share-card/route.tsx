import { ImageResponse } from "next/og";
import { labels } from "@/data/labels";
import { formatUsdcExact } from "@/lib/amounts";
import { formatDuration, formatKLevel, formatPercent } from "@/lib/format";
import {
  closingOdds,
  displaySymbol,
  finalOutcome,
  fitFontSize,
  parseShareAmount,
} from "@/lib/share-card";
import { cardFonts, PADDING, resultStyle, SIZE, theme } from "./art";
import { fetchMarketForShare, tokenImageData } from "./market";

const CONTENT_WIDTH = SIZE.width - 2 * PADDING;

const NOT_FOUND_CACHE = "public, max-age=60";

const notFound = () =>
  new Response(null, { status: 404, headers: { "Cache-Control": NOT_FOUND_CACHE } });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const search = new URL(req.url).searchParams;
  // The amount is the only parameter the card takes. Anything else is not a card of ours.
  if ([...search.keys()].some((key) => key !== "w")) return notFound();
  const parsed = parseShareAmount(search.get("w"));
  if (!parsed) return notFound();

  let market: Awaited<ReturnType<typeof fetchMarketForShare>>;
  try {
    market = await fetchMarketForShare(id);
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const outcome = market && finalOutcome(market, Math.floor(Date.now() / 1000));
  if (!market || !outcome) return notFound();

  const symbol = displaySymbol(market.token.symbol, market.token.address);
  const target = labels.market.target(
    formatKLevel(market.kBps),
    formatDuration(market.durationSec),
  );
  const odds = closingOdds(market, outcome);
  const picture = await tokenImageData(market.token.imageUrl);
  const result = resultStyle[outcome];
  const heading = labels.share.heading[outcome];
  const amount = parsed.amount === null ? null : formatUsdcExact(parsed.amount);

  const stats = [
    odds === null ? null : { label: labels.share.odds, value: formatPercent(odds), grow: 1 },
    amount === null ? null : { label: labels.share.won, value: amount, grow: 2 },
  ].filter((stat) => stat !== null);


  // A card whose token picture could not be loaded stays out of long-lived caches, so a later
  // request can draw it with the picture.
  const cache =
    picture || !market.token.imageUrl
      ? "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"
      : "public, max-age=300";

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: PADDING,
        background: theme.background,
        color: theme.foreground,
        fontFamily: "Fredoka",
        fontWeight: 500,
        fontSize: 32,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: theme.accent }}>
          {labels.appName}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 26px",
            borderRadius: 999,
            background: result.background,
            color: result.color,
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: a decorative icon inside an image, next to its label */}
          <svg
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="none"
            stroke={result.color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {result.icon.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
          {labels.outcome.name(outcome)}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div
          style={{
            display: "flex",
            fontSize: fitFontSize(heading, { max: 68, min: 40, width: CONTENT_WIDTH }),
            fontWeight: 700,
            lineHeight: 1.1,
            whiteSpace: "nowrap",
          }}
        >
          {heading}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {picture ? (
            // biome-ignore lint/performance/noImgElement: Satori draws a plain img; next/image does not apply
            <img
              alt=""
              height={88}
              src={picture}
              style={{ borderRadius: 999, objectFit: "cover" }}
              width={88}
            />
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 88,
                height: 88,
                borderRadius: 999,
                background: theme.surface,
                border: `2px solid ${theme.border}`,
                fontSize: 40,
                fontWeight: 700,
              }}
            >
              {symbol.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <div style={{ display: "flex", fontSize: 56, fontWeight: 700, whiteSpace: "nowrap" }}>
              {symbol}
            </div>
            <div style={{ display: "flex", fontSize: 34, color: theme.muted }}>{target}</div>
          </div>
        </div>
      </div>

      {stats.length > 0 ? (
        <div style={{ display: "flex", gap: 24 }}>
          {stats.map((stat) => (
            <div
              key={stat.label}
              style={{
                display: "flex",
                flexDirection: "column",
                flexGrow: stat.grow,
                flexBasis: 0,
                minWidth: 0,
                gap: 6,
                padding: "22px 28px",
                borderRadius: 24,
                background: theme.surface,
                border: `2px solid ${theme.border}`,
              }}
            >
              <div style={{ display: "flex", fontSize: 26, color: theme.muted }}>{stat.label}</div>
              <div
                style={{
                  display: "flex",
                  fontSize: fitFontSize(stat.value, {
                    max: 64,
                    min: 30,
                    width: (CONTENT_WIDTH - 24) * (stat.grow / (stats.length === 2 ? 3 : 1)) - 56,
                  }),
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                }}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: "flex", fontSize: 24, color: theme.muted }}>
        {labels.attribution.text}
      </div>
    </div>,
    {
      ...SIZE,
      fonts: await cardFonts(),
      headers: { "Cache-Control": cache },
    },
  );
}
