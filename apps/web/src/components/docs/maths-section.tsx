import { Button, Card, Disclosure } from "@heroui/react";
import type { ReactNode } from "react";
import { docsLabels } from "@/data/docs-labels";
import type { Outcome } from "@/data/types";
import { OutcomeIcon, outcomeStyle } from "../outcome";
import { Formula, frac, mi, mn, mo, mtext, paren, row, sub, sumOver, sup, v } from "./math";
import { Reveal } from "./reveal";
import { mutedText, Section } from "./section";

const m = docsLabels.maths;
const order: Outcome[] = ["miss", "hold", "fake"];

function Block({
  title,
  index = 0,
  children,
}: {
  title: string;
  index?: number;
  children: ReactNode;
}) {
  return (
    <Reveal className="h-full" index={index}>
      <Card className="h-full gap-3">
        <Card.Header>
          <h3 className="text-lg font-medium">{title}</h3>
        </Card.Header>
        <Card.Content className="gap-3">{children}</Card.Content>
      </Card>
    </Reveal>
  );
}

function Meaning({ children }: { children: ReactNode }) {
  return <p className={mutedText}>{children}</p>;
}

/** Three prices side by side, widths in proportion, adding up to the whole bar. */
function PriceBar() {
  const widths: Record<Outcome, string> = { miss: "40%", hold: "36%", fake: "24%" };
  return (
    <div
      aria-label={m.items.sum.barLabel}
      className="flex h-12 w-full overflow-hidden rounded-lg"
      role="img"
    >
      {order.map((pick) => (
        <span
          className={`flex items-center justify-center gap-1 text-sm font-semibold tabular-nums ${outcomeStyle[pick].solid}`}
          key={pick}
          style={{ width: widths[pick] }}
        >
          <OutcomeIcon className="size-4 text-current" pick={pick} />
          {docsLabels.card.prices[pick]}
        </span>
      ))}
    </div>
  );
}

const exponent = (index: string) => sup(mi("e"), frac(v("q", index), mi("b")));

function Curious() {
  const c = m.curious;
  return (
    <Reveal>
      <Card>
        <Disclosure>
          <Disclosure.Heading>
            <Button fullWidth size="lg" slot="trigger" variant="ghost">
              <span className="flex-1 text-left">{c.trigger}</span>
              <Disclosure.Indicator />
            </Button>
          </Disclosure.Heading>
          <Disclosure.Content>
            <Disclosure.Body className="flex flex-col gap-6 pt-2">
              <Meaning>{c.intro}</Meaning>
              <div className="flex flex-col gap-3">
                <h3 className="font-medium">{c.price.title}</h3>
                <Formula label={c.price.label}>
                  {row(
                    v("p", "i"),
                    mo("="),
                    frac(exponent("i"), row(sumOver(mi("j")), exponent("j"))),
                  )}
                </Formula>
                <Meaning>{c.price.meaning}</Meaning>
              </div>
              <div className="flex flex-col gap-3">
                <h3 className="font-medium">{c.cost.title}</h3>
                <Formula label={c.cost.label}>
                  {row(
                    mtext(m.items.payout.cost),
                    mo("="),
                    row(mi("C"), paren(sub(mi("q"), mtext(m.symbols.after)))),
                    mo("−"),
                    row(mi("C"), paren(sub(mi("q"), mtext(m.symbols.before)))),
                  )}
                </Formula>
                <Formula label={c.cost.labelC}>
                  {row(
                    mi("C"),
                    paren(mi("q")),
                    mo("="),
                    mi("b"),
                    mo("·"),
                    mi("ln"),
                    sumOver(mi("i")),
                    exponent("i"),
                  )}
                </Formula>
                <Meaning>{c.cost.meaning}</Meaning>
              </div>
            </Disclosure.Body>
          </Disclosure.Content>
        </Disclosure>
      </Card>
    </Reveal>
  );
}

export function MathsSection() {
  const { dump, sum, settle, payout } = m.items;
  return (
    <Section id="maths">
      <div className="grid gap-4 md:grid-cols-2">
        <Block title={dump.title}>
          <Formula label={dump.label}>
            {row(
              mtext(dump.lhs),
              mo("="),
              frac(mtext(dump.fake), row(mtext(dump.real), mo("+"), mtext(dump.fake))),
            )}
          </Formula>
          <Meaning>{dump.meaning}</Meaning>
        </Block>
        <Block index={1} title={sum.title}>
          <PriceBar />
          <Formula label={sum.label}>
            {row(sumOver(mi("i")), v("p", "i"), mo("="), mn("1"))}
          </Formula>
          <Meaning>{sum.meaning}</Meaning>
        </Block>
        <Block index={2} title={settle.title}>
          <Formula label={settle.label}>
            {row(
              mtext(settle.lhs),
              mo("="),
              frac(
                row(
                  sumOver(mi("i")),
                  v("v", "i"),
                  mo("·"),
                  frac(row(v("h", "i"), mo("+"), v("l", "i"), mo("+"), v("c", "i")), mn("3")),
                ),
                row(sumOver(mi("i")), v("v", "i")),
              ),
            )}
          </Formula>
          <Meaning>{settle.meaning}</Meaning>
        </Block>
        <Block index={3} title={payout.title}>
          <Formula label={payout.labelPayout}>
            {row(mtext(payout.payout), mo("="), mtext(payout.winning), mo("×"), mtext(payout.one))}
          </Formula>
          <Meaning>{payout.meaningPayout}</Meaning>
          <Formula label={payout.labelPnl}>
            {row(mtext(payout.pnl), mo("="), mtext(payout.payout), mo("−"), mtext(payout.cost))}
          </Formula>
          <Meaning>{payout.meaningPnl}</Meaning>
        </Block>
      </div>
      <Curious />
    </Section>
  );
}
