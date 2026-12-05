import { Card } from "@heroui/react";
import { ArrowRight } from "lucide-react";
import { docsLabels } from "@/data/docs-labels";
import { StateChip } from "../market-bits";
import { Reveal } from "./reveal";
import { mutedText, Section } from "./section";

const t = docsLabels.lifecycle;

function Arrow({ lines }: { lines: string[] }) {
  return (
    <li className="flex max-w-44 flex-col items-center gap-1 text-center text-sm">
      <ArrowRight aria-hidden className="size-5 rotate-90 text-muted md:rotate-0" />
      {lines.map((line, i) => (
        <span className={i === 0 ? "font-medium" : mutedText} key={line}>
          {line}
        </span>
      ))}
    </li>
  );
}

export function LifecycleSection() {
  return (
    <Section id="lifecycle">
      <Reveal>
        <Card>
          <Card.Content className="gap-6">
            <ol
              aria-label={t.flowLabel}
              className="flex flex-col items-center gap-3 md:flex-row md:justify-center md:gap-4"
            >
              <li>
                <StateChip state="open" />
              </li>
              <Arrow lines={[t.deadline, t.toResult]} />
              <li>
                <StateChip state="proposed" />
              </li>
              <Arrow lines={[t.toFinal]} />
              <li>
                <StateChip state="finalized" />
              </li>
            </ol>
            <div className="flex flex-col gap-3 border-t border-border pt-4">
              <h3 className="font-medium">{t.reviewTitle}</h3>
              <ol className="flex flex-col items-center gap-3 md:flex-row md:justify-start md:gap-4">
                <li>
                  <StateChip state="under_review" />
                </li>
                <Arrow lines={[t.toVoid]} />
                <li>
                  <StateChip state="voided" />
                </li>
              </ol>
              <p className={mutedText}>{t.reviewText}</p>
            </div>
          </Card.Content>
        </Card>
      </Reveal>
    </Section>
  );
}
