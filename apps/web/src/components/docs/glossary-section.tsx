import { buttonVariants, Card } from "@heroui/react";
import { ArrowLeftRight, Droplets, HandCoins, Layers, Scale, TrendingUp } from "lucide-react";
import NextLink from "next/link";
import { docsLabels } from "@/data/docs-labels";
import { Reveal } from "./reveal";
import { mutedText, Section } from "./section";
import { appHref } from "@/lib/routes";

const icons = [TrendingUp, HandCoins, Droplets, ArrowLeftRight, Layers, Scale];

export function GlossarySection() {
  return (
    <Section id="glossary">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {docsLabels.glossary.map((entry, i) => {
          const Icon = icons[i] ?? Scale;
          return (
            <li key={entry.term}>
              <Reveal className="h-full" index={i}>
                <Card className="h-full">
                  <Card.Content className="flex-row items-start gap-3">
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-secondary"
                    >
                      <Icon className="size-5" />
                    </span>
                    <dl className="flex flex-col">
                      <dt className="font-medium">{entry.term}</dt>
                      <dd className={mutedText}>{entry.text}</dd>
                    </dl>
                  </Card.Content>
                </Card>
              </Reveal>
            </li>
          );
        })}
      </ul>
      <Reveal className="flex flex-wrap items-center gap-4">
        <p className="text-lg font-medium">{docsLabels.cta.text}</p>
        <NextLink className={buttonVariants({ variant: "primary", size: "lg" })} href={appHref()}>
          {docsLabels.cta.markets}
        </NextLink>
      </Reveal>
    </Section>
  );
}
