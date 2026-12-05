import { Card } from "@heroui/react";
import { OutcomeChip } from "@/components/outcome";
import { landingLabels } from "@/data/landing-labels";
import type { Outcome } from "@/data/types";
import { Section } from "./landing-frame";
import { tone } from "./palette";
import { Reveal } from "./reveal";
import { SplitDiagram } from "./split-diagram";

const { split } = landingLabels;
const outcomes: Outcome[] = ["miss", "hold", "fake"];

/** 1 USDC → one token of each outcome. */
export function Split() {
  return (
    <Section id="split" sub={split.sub} title={split.title}>
      <Reveal className="mx-auto max-w-xl">
        <Card className="gap-5 border-2 border-accent/50 p-5 sm:p-6">
          <Card.Content>
            <SplitDiagram
              lineClass="stroke-accent"
              parts={outcomes.map((pick) => ({ key: pick, node: <OutcomeChip pick={pick} /> }))}
              source={split.source}
              sourceClass={`border-accent bg-accent/15 ${tone.greenInk}`}
            />
          </Card.Content>
          <Card.Footer>
            <p className={tone.mutedInk}>{split.caption}</p>
          </Card.Footer>
        </Card>
      </Reveal>
    </Section>
  );
}
