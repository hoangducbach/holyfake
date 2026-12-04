import { ImageResponse } from "next/og";
import { labels } from "@/data/labels";
import { listPositions, mockNow } from "@/data/mock";
import { formatKLevel, formatPercent, formatUsdc } from "@/lib/format";
import { targetParts } from "@/lib/market";
import { positionStatus } from "@/lib/positions";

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

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = listPositions(mockNow()).find(
    (r) =>
      r.market.id === id &&
      r.market.state === "finalized" &&
      r.market.settlement.outcome === "fake" &&
      r.position.outcome === "fake",
  );
  if (!row) return new Response(null, { status: 404 });

  const { market, position } = row;
  const status = positionStatus(position, market);
  const won = status.kind === "claimable" ? status.amount : 0;
  const { kLevel, duration } = targetParts(market);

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
          {labels.share.cardSubtitle(market.token.symbol, labels.market.target(kLevel, duration))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 24 }}>
        {[
          { label: labels.share.odds, value: formatPercent(position.avgPrice) },
          { label: labels.share.won, value: formatUsdc(won) },
          { label: labels.market.kLevel, value: formatKLevel(market.kBps) },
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
