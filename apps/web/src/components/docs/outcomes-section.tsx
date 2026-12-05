import { Card, Chip } from "@heroui/react";
import { docsLabels } from "@/data/docs-labels";
import type { Outcome } from "@/data/types";
import { OutcomeChip, outcomeStyle } from "../outcome";
import { PricePath } from "./price-path";
import { Reveal } from "./reveal";
import { mutedText, Section } from "./section";

const t = docsLabels.outcomes;
const order: Outcome[] = ["miss", "hold", "fake"];

export function OutcomesSection() {
  return (
    <Section id="outcomes">
      <ul className="grid gap-4 md:grid-cols-3">
        {order.map((pick, i) => (
          <li key={pick}>
            <Reveal className="h-full" index={i}>
              <Card className={`h-full gap-4 border ${outcomeStyle[pick].tint}`}>
                <Card.Header className="flex-row flex-wrap items-center justify-between gap-2">
                  <h3>
                    <OutcomeChip pick={pick} size="lg" />
                  </h3>
                  <Chip size="sm" variant="secondary">
                    <Chip.Label>{t.winTag}</Chip.Label>
                  </Chip>
                </Card.Header>
                <Card.Content className="gap-3">
                  <div className="rounded-lg bg-surface p-2">
                    <PricePath outcome={pick} />
                  </div>
                  <p>{t.pays(pick)}</p>
                </Card.Content>
              </Card>
            </Reveal>
          </li>
        ))}
      </ul>
      <Reveal>
        <Card className={`border ${outcomeStyle.touch.tint}`}>
          <Card.Content className="flex-row flex-wrap items-center gap-3">
            <OutcomeChip pick="touch" size="lg" />
            <span aria-hidden className="text-xl font-semibold">
              {t.equals}
            </span>
            <OutcomeChip pick="hold" />
            <span aria-hidden className="text-xl font-semibold">
              {t.plus}
            </span>
            <OutcomeChip pick="fake" />
            <p className={`w-full ${mutedText}`}>{t.pumpedIs}</p>
          </Card.Content>
        </Card>
      </Reveal>
    </Section>
  );
}
