import { Avatar, Card, Chip, Label, ProgressBar } from "@heroui/react";
import { Target } from "lucide-react";
import { docsLabels } from "@/data/docs-labels";
import type { Outcome } from "@/data/types";
import { OutcomeIcon } from "../outcome";
import { Reveal } from "./reveal";
import { mutedText, NumberDot, Section } from "./section";

const t = docsLabels.card;
const order: Outcome[] = ["miss", "hold", "fake"];
const names = docsLabels.outcomes.name;

/** A static look-alike of the market card, with its four parts numbered. */
function ExampleCard() {
  return (
    <Card className="w-full max-w-sm gap-4" aria-label={t.cardLabel} role="img">
      <Card.Header className="flex-row items-center gap-3">
        <Avatar>
          <Avatar.Fallback>{t.token.slice(0, 2)}</Avatar.Fallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-medium">{t.token}</p>
          <p className={`truncate text-sm ${mutedText}`}>{t.tokenName}</p>
        </div>
        <NumberDot n={1} />
        <Chip size="sm" variant="secondary">
          <Target aria-hidden className="size-4" />
          <Chip.Label className="tabular-nums">{t.target}</Chip.Label>
        </Chip>
      </Card.Header>
      <Card.Content className="gap-4">
        <div className="flex items-start gap-2">
          <NumberDot n={2} />
          <p className="flex flex-col">
            <span className="text-4xl font-semibold tabular-nums">{t.dump}</span>
            <span className={`text-sm ${mutedText}`}>{t.dumpSuffix}</span>
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <p className={`flex items-center gap-2 text-sm ${mutedText}`}>
            <NumberDot n={3} />
            {t.pricesUnit}
          </p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {order.map((pick) => (
              <div className="flex flex-col" key={pick}>
                <dt className={`flex items-center gap-1 text-sm ${mutedText}`}>
                  <OutcomeIcon pick={pick} />
                  {names(pick)}
                </dt>
                <dd className="text-lg font-semibold tabular-nums">{t.prices[pick]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card.Content>
      <Card.Footer className="flex-col items-stretch gap-3">
        <div className="flex items-start gap-2">
          <NumberDot n={4} />
          <ProgressBar
            aria-label={t.closesIn}
            className="w-full"
            color="accent"
            size="sm"
            value={60}
            valueLabel={t.timeLeft}
          >
            <Label className={`text-sm ${mutedText}`}>{t.closesIn}</Label>
            <ProgressBar.Output className="text-sm font-medium tabular-nums">
              {t.timeLeft}
            </ProgressBar.Output>
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
        </div>
      </Card.Footer>
    </Card>
  );
}

export function CardSection() {
  return (
    <Section id="card">
      <div className="grid items-center gap-8 md:grid-cols-2">
        <Reveal className="flex flex-col items-center gap-2 md:items-start">
          <ExampleCard />
          <p className={`text-sm ${mutedText}`}>{t.exampleNote}</p>
        </Reveal>
        <ol className="flex flex-col gap-4">
          {t.notes.map((note, i) => (
            <li key={note.title}>
              <Reveal index={i}>
                <div className="flex items-start gap-3">
                  <NumberDot n={i + 1} />
                  <div className="flex flex-col">
                    <h3 className="font-medium">{note.title}</h3>
                    <p className={mutedText}>{note.text}</p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}
