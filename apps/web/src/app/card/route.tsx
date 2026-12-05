import { ImageResponse } from "next/og";
import {
  cardFonts,
  PADDING,
  resultStyle,
  SIZE,
  theme,
} from "@/app/app/markets/[id]/share-card/art";
import { labels } from "@/data/labels";
import type { Outcome } from "@/data/types";

const outcomes: Outcome[] = ["miss", "hold", "fake"];

/**
 * The card a link shows when its page has none of its own: the name, the question, and the three
 * results. The same image for every request, so caches may keep it.
 */
export async function GET() {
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
      <div style={{ display: "flex", fontSize: 56, fontWeight: 700, color: theme.accent }}>
        {labels.appName}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
        <div style={{ display: "flex", fontSize: 76, fontWeight: 700, lineHeight: 1.1 }}>
          {labels.tagline}
        </div>
        <div style={{ display: "flex", gap: 20 }}>
          {outcomes.map((pick) => {
            const style = resultStyle[pick];
            return (
              <div
                key={pick}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 28px",
                  borderRadius: 999,
                  background: style.background,
                  color: style.color,
                  fontSize: 32,
                  fontWeight: 700,
                }}
              >
                {/* biome-ignore lint/a11y/noSvgWithoutTitle: a decorative icon inside an image, next to its label */}
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={style.color}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {style.icon.map((d) => (
                    <path key={d} d={d} />
                  ))}
                </svg>
                {labels.outcome.name(pick)}
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", fontSize: 24, color: theme.muted }}>
        {labels.attribution.text}
      </div>
    </div>,
    {
      ...SIZE,
      fonts: await cardFonts(),
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" },
    },
  );
}
