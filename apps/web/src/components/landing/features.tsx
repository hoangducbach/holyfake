import { Card } from "@heroui/react";
import {
  ChartCandlestick,
  Coins,
  Droplets,
  FileCheck,
  type LucideIcon,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import { type FeatureKey, landingLabels } from "@/data/landing-labels";
import { Section } from "./landing-frame";
import { tone } from "./palette";
import { Reveal } from "./reveal";

const { features } = landingLabels;

const icons: Record<FeatureKey, LucideIcon> = {
  liquidity: Droplets,
  maxLoss: ShieldCheck,
  short: TrendingDown,
  closes: ChartCandlestick,
  settle: Coins,
  proof: FileCheck,
};

/** Icon badges rotate through the green and the two Solana colours. */
const badges = [
  `bg-accent/15 ${tone.greenInk}`,
  `${tone.violetSoft} ${tone.violetText}`,
  `${tone.tealSoft} ${tone.tealText}`,
];

const keys = Object.keys(features.items) as FeatureKey[];

export function Features() {
  return (
    <Section id="features" title={features.title}>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {keys.map((key, i) => {
          const Icon = icons[key];
          const item = features.items[key];
          return (
            <li key={key}>
              <Reveal className="h-full" index={i}>
                <Card className="h-full gap-3 p-5">
                  <span
                    className={`flex size-12 items-center justify-center rounded-xl ${badges[i % badges.length]}`}
                  >
                    <Icon aria-hidden className="size-6" />
                  </span>
                  <Card.Title className="text-lg font-medium">{item.title}</Card.Title>
                  <Card.Description className={tone.mutedInk}>{item.body}</Card.Description>
                </Card>
              </Reveal>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
