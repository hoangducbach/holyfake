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

function PendleToken({ code, name, className }: { code: string; name: string; className: string }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 ${className}`}>
      <span className="font-semibold">{code}</span>
      <span className="text-sm">{name}</span>
    </span>
  );
}

/** 1 USDC → three outcome tokens, beside Pendle's 1 asset → PT + YT. */
export function Split() {
  return (
    <Section id="split" sub={split.sub} title={split.title}>
      <div className="grid gap-6 md:grid-cols-2">
        <Reveal>
          <Card className="h-full gap-5 border-2 border-accent/50 p-5 sm:p-6">
            <Card.Header>
              <Card.Title className="text-2xl font-semibold">{split.holyfake.name}</Card.Title>
            </Card.Header>
            <Card.Content>
              <SplitDiagram
                lineClass="stroke-accent"
                parts={outcomes.map((pick) => ({ key: pick, node: <OutcomeChip pick={pick} /> }))}
                source={split.holyfake.source}
                sourceClass={`border-accent bg-accent/15 ${tone.greenInk}`}
              />
            </Card.Content>
            <Card.Footer>
              <p className={tone.mutedInk}>{split.holyfake.caption}</p>
            </Card.Footer>
          </Card>
        </Reveal>
        <Reveal index={1}>
          <Card className="h-full gap-5 p-5 sm:p-6">
            <Card.Header>
              <Card.Title className="text-2xl font-semibold">{split.pendle.name}</Card.Title>
            </Card.Header>
            <Card.Content>
              <SplitDiagram
                lineClass="stroke-(--hf-violet)"
                parts={[
                  {
                    key: "pt",
                    node: (
                      <PendleToken
                        className={`${tone.tealBorder} ${tone.tealSoft} ${tone.tealText}`}
                        code={split.pendle.pt}
                        name={split.pendle.ptName}
                      />
                    ),
                  },
                  {
                    key: "yt",
                    node: (
                      <PendleToken
                        className={`${tone.violetBorder} ${tone.violetSoft} ${tone.violetText}`}
                        code={split.pendle.yt}
                        name={split.pendle.ytName}
                      />
                    ),
                  },
                ]}
                source={split.pendle.source}
                sourceClass={`${tone.violetBorder} ${tone.violetSoft} ${tone.violetText}`}
              />
            </Card.Content>
            <Card.Footer>
              <p className={tone.mutedInk}>{split.pendle.caption}</p>
            </Card.Footer>
          </Card>
        </Reveal>
      </div>
    </Section>
  );
}
