import { Card, Chip } from "@heroui/react";
import { OutcomeChip, outcomeStyle } from "@/components/outcome";
import { landingLabels } from "@/data/landing-labels";
import type { Outcome } from "@/data/types";
import { Section } from "./landing-frame";
import { OutcomePath } from "./marks";
import { tone } from "./palette";
import { Reveal } from "./reveal";

const { how } = landingLabels;
const outcomes: Outcome[] = ["miss", "hold", "fake"];

/** One example market, built from the app's own outcome chips, with a sketch of each ending. */
export function HowItWorks() {
  return (
    <Section id="how" sub={how.sub} title={how.title}>
      <Reveal className="mx-auto max-w-4xl">
        <Card className="gap-6 p-4 sm:p-6">
          <Card.Header className="items-start gap-2">
            <Chip size="sm" variant="secondary">
              <Chip.Label>{how.exampleLabel}</Chip.Label>
            </Chip>
            <Card.Title className="text-xl font-medium sm:text-2xl">{how.example}</Card.Title>
          </Card.Header>
          <Card.Content>
            <ul className="grid gap-4 sm:grid-cols-3">
              {outcomes.map((pick, i) => (
                <li key={pick}>
                  <Reveal
                    className={`flex h-full flex-col gap-3 rounded-2xl border p-4 ${outcomeStyle[pick].tint}`}
                    index={i + 1}
                  >
                    <OutcomeChip pick={pick} />
                    <OutcomePath shape={pick} />
                    <p className="font-medium">{how.outcomes[pick]}</p>
                    <p className="mt-auto text-2xl font-semibold tabular-nums">{how.pays}</p>
                  </Reveal>
                </li>
              ))}
            </ul>
          </Card.Content>
          <Card.Footer className="flex-col items-start gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <OutcomeChip pick="touch" size="sm" />
              <p>{how.pumped}</p>
            </div>
            <p className={`text-sm ${tone.mutedInk}`}>{how.dumpChance}</p>
          </Card.Footer>
        </Card>
      </Reveal>
    </Section>
  );
}
