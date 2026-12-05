import { Card, Chip } from "@heroui/react";
import {
  ArrowLeftRight,
  HandCoins,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Trophy,
  Undo2,
} from "lucide-react";
import { docsLabels } from "@/data/docs-labels";
import { OutcomeChip } from "../outcome";
import { Reveal } from "./reveal";
import { mutedText, Section } from "./section";

const t = docsLabels.position;

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className={`text-sm ${mutedText}`}>{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Result({
  title,
  payout,
  pnl,
  win,
}: {
  title: string;
  payout: string;
  pnl: string;
  win: boolean;
}) {
  const Icon = win ? TrendingUp : TrendingDown;
  return (
    <Card
      className={`h-full gap-3 border ${win ? "border-success/40 bg-success/10" : "border-danger/40 bg-danger/10"}`}
    >
      <Card.Header className="flex-row items-center gap-2">
        <Icon aria-hidden className={`size-5 ${win ? "text-success" : "text-danger"}`} />
        <h3 className="font-medium">{title}</h3>
      </Card.Header>
      <Card.Content>
        <dl className="grid grid-cols-2 gap-3">
          <Figure label={t.payout} value={payout} />
          <Figure label={t.pnl} value={pnl} />
        </dl>
      </Card.Content>
    </Card>
  );
}

const exitIcons = [HandCoins, Undo2, Trophy];

export function PositionSection() {
  return (
    <Section id="position">
      <div className="grid gap-6 md:grid-cols-2">
        <Reveal className="flex flex-col gap-4">
          <Card className="gap-3">
            <Card.Content className="gap-3">
              <dl className="grid grid-cols-2 gap-3">
                <Figure label={t.paid} value={t.paidValue} />
                <div className="flex flex-col gap-1">
                  <dt className={`text-sm ${mutedText}`}>{t.hold}</dt>
                  <dd>
                    <OutcomeChip pick="hold" size="sm" />
                  </dd>
                </div>
              </dl>
              <p className="text-lg font-medium tabular-nums">{t.holdValue}</p>
            </Card.Content>
          </Card>
          <div className="grid grid-cols-2 gap-4">
            <Result payout={t.winPayout} pnl={t.winPnl} title={t.wins} win />
            <Result payout={t.losePayout} pnl={t.losePnl} title={t.loses} win={false} />
          </div>
          <p className={`text-sm ${mutedText}`}>{t.exampleNote}</p>
        </Reveal>
        <div className="flex flex-col gap-4">
          <Reveal>
            <Card className="border border-success/40 bg-success/10">
              <Card.Content className="flex-row items-start gap-3">
                <ShieldCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-success" />
                <div className="flex flex-col">
                  <h3 className="font-medium">{t.noLiquidationTitle}</h3>
                  <p>{t.noLiquidationText}</p>
                </div>
              </Card.Content>
            </Card>
          </Reveal>
          <Reveal index={1}>
            <h3 className="mb-2 font-medium">{t.exitsTitle}</h3>
            <ul className="flex flex-col gap-3">
              {t.exits.map((exit, i) => {
                const Icon = exitIcons[i] ?? HandCoins;
                return (
                  <li className="flex items-start gap-3" key={exit.title}>
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-secondary"
                    >
                      <Icon className="size-5" />
                    </span>
                    <div className="flex flex-col">
                      <span className="font-medium">{exit.title}</span>
                      <span className={mutedText}>{exit.text}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Reveal>
          <Reveal index={2}>
            <Card>
              <Card.Content className="gap-3">
                <h3 className="font-medium">{t.setsTitle}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Chip color="accent" size="lg" variant="primary">
                    <Chip.Label className="tabular-nums">{t.setCost}</Chip.Label>
                  </Chip>
                  <ArrowLeftRight aria-hidden className="size-5" />
                  <OutcomeChip pick="miss" size="sm" />
                  <OutcomeChip pick="hold" size="sm" />
                  <OutcomeChip pick="fake" size="sm" />
                </div>
                <p className={mutedText}>{t.setsText}</p>
              </Card.Content>
            </Card>
          </Reveal>
        </div>
      </div>
    </Section>
  );
}
