import { ImageResponse } from "next/og";
import { labels } from "@/data/labels";
import { formatUsdcExact } from "@/lib/amounts";
import { formatDuration, formatKLevel, formatPercent } from "@/lib/format";
import { parseShareCard } from "@/lib/share-card";

/**
 * The one place outside the chart with literal colours: next/og renders with Satori, which cannot
 * read CSS variables or Tailwind classes. These are the dark theme's tokens from globals.css,
 * converted from oklch to sRGB. Keep them in step with that file.
 */
const theme = {
  background: "#040604",
  surface: "#141b12",
  border: "#262a26",
  foreground: "#f9fef8",
  muted: "#9aa398",
  danger: "#da3560",
  dangerForeground: "#fcfcfc",
} as const;

export function GET(req: Request) {
  const card = parseShareCard(new URL(req.url).searchParams);
  if (!card) return new Response(null, { status: 400 });
  const kLevel = formatKLevel(card.kBps);
  const duration = formatDuration(card.durationSec);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 64,
        background: theme.background,
        color: theme.foreground,
        fontSize: 32,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>{labels.appName}</div>
        <div
          style={{
            display: "flex",
            padding: "10px 24px",
            borderRadius: 999,
            background: theme.danger,
            color: theme.dangerForeground,
            fontSize: 28,
          }}
        >
          {labels.outcome.name("fake")}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>
          {labels.share.heading}
        </div>
        <div style={{ display: "flex", fontSize: 40, color: theme.muted }}>
          {labels.share.cardSubtitle(card.symbol, labels.market.target(kLevel, duration))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 24 }}>
        {[
          { label: labels.share.odds, value: formatPercent(card.odds) },
          { label: labels.share.won, value: formatUsdcExact(card.won) },
          { label: labels.market.kLevel, value: kLevel },
        ].map((stat) => (
          <div
            key={stat.label}
            style={{
              display: "flex",
              flexDirection: "column",
              flexGrow: 1,
              gap: 8,
              padding: 28,
              borderRadius: 24,
              background: theme.surface,
              border: `2px solid ${theme.border}`,
            }}
          >
            <div style={{ display: "flex", fontSize: 26, color: theme.muted }}>{stat.label}</div>
            <div style={{ display: "flex", fontSize: 44, fontWeight: 700, whiteSpace: "nowrap" }}>
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", fontSize: 24, color: theme.muted }}>
        {labels.attribution.text}
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
