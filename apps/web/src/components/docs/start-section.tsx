import { Avatar, Card, Chip } from "@heroui/react";
import { ChevronRight, Coins, Network, Target, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { docsLabels } from "@/data/docs-labels";
import { OutcomeChip } from "../outcome";
import { Reveal } from "./reveal";
import { mutedText, NumberDot, Section } from "./section";

const t = docsLabels.start;

function Picture({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden
      className="flex min-h-32 flex-col items-center justify-center gap-3 rounded-lg bg-surface-secondary p-3"
    >
      {children}
    </div>
  );
}

function ConnectPicture() {
  return (
    <Picture>
      <Chip color="accent" size="lg" variant="primary">
        <Wallet aria-hidden className="size-4" />
        <Chip.Label>{t.connect}</Chip.Label>
      </Chip>
      <Chip size="sm" variant="soft">
        <Network aria-hidden className="size-4" />
        <Chip.Label className="[.light_&]:text-foreground">{t.devnet}</Chip.Label>
      </Chip>
    </Picture>
  );
}

function FundsPicture() {
  return (
    <Picture>
      <Chip color="accent" size="lg" variant="primary">
        <Coins aria-hidden className="size-4" />
        <Chip.Label>{t.getFunds}</Chip.Label>
      </Chip>
      <div className="flex gap-2">
        <Chip size="sm" variant="soft">
          <Chip.Label className="[.light_&]:text-foreground">{t.usdc}</Chip.Label>
        </Chip>
        <Chip size="sm" variant="soft">
          <Chip.Label className="[.light_&]:text-foreground">{t.sol}</Chip.Label>
        </Chip>
      </div>
    </Picture>
  );
}

function PickPicture() {
  return (
    <Picture>
      <div className="flex items-center gap-2">
        <Avatar size="sm">
          <Avatar.Fallback>{t.exampleToken.slice(0, 2)}</Avatar.Fallback>
        </Avatar>
        <span className="font-medium">{t.exampleToken}</span>
      </div>
      <Chip size="sm" variant="secondary">
        <Target aria-hidden className="size-4" />
        <Chip.Label className="tabular-nums">{docsLabels.card.target}</Chip.Label>
      </Chip>
    </Picture>
  );
}

function BuyPicture() {
  return (
    <Picture>
      <OutcomeChip pick="hold" size="sm" />
      <div className="flex w-full items-baseline justify-between gap-2 text-sm">
        <span className={mutedText}>{t.amount}</span>
        <span className="text-lg font-semibold tabular-nums">{t.amountExample}</span>
      </div>
      <Chip color="accent" size="sm" variant="primary">
        <Chip.Label>{t.sign}</Chip.Label>
      </Chip>
    </Picture>
  );
}

const pictures = [ConnectPicture, FundsPicture, PickPicture, BuyPicture];

export function StartSection() {
  return (
    <Section id="start">
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {t.steps.map((step, i) => {
          const Pic = pictures[i] ?? ConnectPicture;
          return (
            <li className="relative" key={step.title}>
              <Reveal className="h-full" index={i}>
                <Card className="h-full gap-4">
                  <Card.Header className="flex-row items-center gap-3">
                    <NumberDot n={i + 1} />
                    <h3 className="text-lg font-medium">{step.title}</h3>
                  </Card.Header>
                  <Card.Content className="gap-3">
                    <Pic />
                    <p>{step.text}</p>
                  </Card.Content>
                </Card>
              </Reveal>
              {i < t.steps.length - 1 ? (
                <ChevronRight
                  aria-hidden
                  className="absolute top-1/2 -right-3.5 z-10 hidden size-5 -translate-y-1/2 text-muted lg:block"
                />
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className={`text-sm ${mutedText}`}>
        {t.fee} {t.maxTrade}
      </p>
    </Section>
  );
}
