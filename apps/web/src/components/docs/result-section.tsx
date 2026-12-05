import { Card, Chip } from "@heroui/react";
import { Check, FileCheck, X } from "lucide-react";
import type { ReactNode } from "react";
import { docsLabels } from "@/data/docs-labels";
import { StateChip } from "../market-bits";
import { OutcomeChip } from "../outcome";
import { CandlePicture, GapBars, SettleBars } from "./candle-pictures";
import { Reveal } from "./reveal";
import { mutedText, Section } from "./section";

const t = docsLabels.result;

function Tile({
  title,
  text,
  index,
  children,
}: {
  title: string;
  text: string;
  index: number;
  children: ReactNode;
}) {
  return (
    <li>
      <Reveal className="h-full" index={index}>
        <Card className="h-full gap-3">
          <Card.Header>
            <h3 className="text-lg font-medium">{title}</h3>
          </Card.Header>
          <Card.Content className="gap-3">
            <div className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-lg bg-surface-secondary p-3">
              {children}
            </div>
            <p className={mutedText}>{text}</p>
          </Card.Content>
        </Card>
      </Reveal>
    </li>
  );
}

function CandleCase({ kind }: { kind: "counts" | "wick" }) {
  const counts = kind === "counts";
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="w-full max-w-48 rounded-lg bg-surface-secondary p-2">
        <CandlePicture kind={kind} />
      </div>
      <Chip color={counts ? "success" : "default"} size="md" variant="soft">
        {counts ? <Check aria-hidden className="size-4" /> : <X aria-hidden className="size-4" />}
        <Chip.Label className="[.light_&]:text-foreground">
          {counts ? t.counts : t.notCounts}
        </Chip.Label>
      </Chip>
      <p className={`text-center text-sm ${mutedText}`}>{counts ? t.closeAbove : t.wickOnly}</p>
    </div>
  );
}

export function ResultSection() {
  return (
    <Section id="result">
      <Reveal>
        <Card>
          <Card.Header>
            <h3 className="text-lg font-medium">{t.touchTitle}</h3>
          </Card.Header>
          <Card.Content className="gap-4">
            <p className={mutedText}>{t.touchText}</p>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <CandleCase kind="counts" />
              <CandleCase kind="wick" />
            </div>
            <ul className="grid gap-2 sm:grid-cols-3">
              {t.outcomeIf.map((row) => (
                <li className="flex flex-col items-start gap-1" key={row.pick}>
                  <OutcomeChip pick={row.pick} size="sm" />
                  <span className={`text-sm ${mutedText}`}>{row.when}</span>
                </li>
              ))}
            </ul>
          </Card.Content>
        </Card>
      </Reveal>
      <ul className="grid gap-4 md:grid-cols-3">
        <Tile index={0} text={t.settleText} title={t.settleTitle}>
          <div className="w-full max-w-48">
            <SettleBars />
          </div>
          <span className="text-sm font-medium">{t.last5}</span>
        </Tile>
        <Tile index={1} text={t.reviewText} title={t.reviewTitle}>
          <div className="w-full max-w-48">
            <GapBars />
          </div>
          <StateChip size="sm" state="under_review" />
        </Tile>
        <Tile index={2} text={t.proofText} title={t.proofTitle}>
          <Chip size="lg" variant="secondary">
            <FileCheck aria-hidden className="size-4" />
            <Chip.Label className="font-mono">{t.sha}</Chip.Label>
          </Chip>
        </Tile>
      </ul>
      <p className={mutedText}>{t.settleAt}</p>
    </Section>
  );
}
