import { Card, Link } from "@heroui/react";
import type { ReactNode } from "react";
import { landingLabels } from "@/data/landing-labels";
import { Section } from "./landing-frame";
import { SolanaMark } from "./marks";
import { tone } from "./palette";
import { Reveal } from "./reveal";

const { sponsors } = landingLabels;

/**
 * Official logo files go here once we have them: drop them in apps/web/public/landing/sponsors/
 * and set the path. Until then Solana shows the drawn mark and CoinGecko shows its name.
 */
const officialLogo: { solana: string | null; coingecko: string | null } = {
  solana: null, // e.g. "/landing/sponsors/solana.svg"
  coingecko: null, // e.g. "/landing/sponsors/coingecko.svg"
};

function LogoSlot({
  src,
  alt,
  fallback,
}: {
  src: string | null;
  alt: string;
  fallback: ReactNode;
}) {
  if (!src) return fallback;
  // biome-ignore lint/performance/noImgElement: a small static logo; next/image adds nothing
  return <img alt={alt} className="h-12 w-auto" height={48} src={src} width={160} />;
}

export function Sponsors() {
  return (
    <Section id="sponsors" title={sponsors.title}>
      <ul className="mx-auto grid max-w-3xl gap-4 sm:grid-cols-2">
        <li>
          <Reveal className="h-full">
            <Card className="h-full flex-row items-center gap-4 p-5">
              <LogoSlot
                alt={sponsors.solana}
                fallback={<SolanaMark className="size-12 shrink-0" />}
                src={officialLogo.solana}
              />
              <div className="flex flex-col">
                <p className="text-2xl font-semibold">{sponsors.solana}</p>
                <p className={tone.mutedInk}>{sponsors.solanaNote}</p>
              </div>
            </Card>
          </Reveal>
        </li>
        <li>
          <Reveal className="h-full" index={1}>
            <Card className="h-full flex-row items-center gap-4 p-5">
              <LogoSlot
                alt={sponsors.coingecko}
                fallback={
                  <span
                    aria-hidden
                    className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent/15 text-2xl font-semibold text-(--hf-green-ink)"
                  >
                    {sponsors.coingecko.charAt(0)}
                  </span>
                }
                src={officialLogo.coingecko}
              />
              <div className="flex flex-col items-start">
                <p className="text-2xl font-semibold">{sponsors.coingecko}</p>
                <Link
                  className="min-h-11"
                  href={sponsors.coingeckoHref}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {sponsors.coingeckoNote}
                  <span className="sr-only"> {sponsors.opensInNewTab}</span>
                  <Link.Icon aria-hidden />
                </Link>
              </div>
            </Card>
          </Reveal>
        </li>
      </ul>
    </Section>
  );
}
