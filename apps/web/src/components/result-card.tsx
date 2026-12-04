"use client";

import { Button, Card, Disclosure, Link, Separator } from "@heroui/react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { labels } from "@/data/labels";
import type { Market, Proof } from "@/data/types";
import { formatKLevel, formatTokenPrice } from "@/lib/format";
import { duration, ease, spring } from "@/lib/motion";
import { ClaimArea } from "./claim";
import { OutcomeChip } from "./outcome";

type ClosedMarket = Exclude<Market, { state: "open" }>;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-right font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function ProofRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="break-all font-mono text-sm">{children}</dd>
    </div>
  );
}

function ExternalLink({ href }: { href: string }) {
  return (
    <Link className="font-sans" href={href} rel="noopener noreferrer" target="_blank">
      {labels.result.open}
      <Link.Icon aria-hidden />
    </Link>
  );
}

function ProofSection({ market, proof }: { market: ClosedMarket; proof: Proof }) {
  return (
    <Disclosure>
      <Disclosure.Heading>
        <Button fullWidth size="lg" slot="trigger" variant="ghost">
          <span className="flex-1 text-left">{labels.result.proof}</span>
          <Disclosure.Indicator />
        </Button>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body className="flex flex-col gap-4 pt-2">
          <p className="text-sm text-muted">{labels.result.proofIntro}</p>
          <dl className="flex flex-col gap-4">
            {proof.proofUrl ? (
              <ProofRow label={labels.result.proofFile}>
                <ExternalLink href={proof.proofUrl} />
              </ProofRow>
            ) : null}
            {proof.proofHash ? (
              <ProofRow label={labels.result.proofHash}>{proof.proofHash}</ProofRow>
            ) : null}
            <ProofRow label={labels.result.pool}>{market.poolAddress}</ProofRow>
            <ProofRow label={labels.result.tokenMint}>{market.token.address}</ProofRow>
            {proof.marketAddress ? (
              <ProofRow label={labels.result.marketAccount}>{proof.marketAddress}</ProofRow>
            ) : null}
            {proof.programId ? (
              <ProofRow label={labels.result.program}>{proof.programId}</ProofRow>
            ) : null}
          </dl>
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}

/** After the deadline: what happened, the numbers behind it, the claim, and the proof. */
export function ResultCard({ market }: { market: ClosedMarket }) {
  const settlement =
    market.state === "proposed" || market.state === "finalized" ? market.settlement : null;

  return (
    <Card className="gap-4">
      <Card.Header className="gap-3">
        <Card.Title className="text-lg font-medium">{labels.result.title}</Card.Title>
        {/* The result reveal: when it lands while the page is open, the outcome pops in and the
            settle price follows it. A page that loads with a result shows both still. */}
        <AnimatePresence initial={false}>
          {settlement ? (
            <motion.span
              key="outcome"
              animate={{ opacity: 1, scale: 1 }}
              className="inline-flex self-start"
              initial={{ opacity: 0, scale: 0.8 }}
              transition={spring.pop}
            >
              <OutcomeChip pick={settlement.outcome} size="lg" />
            </motion.span>
          ) : null}
        </AnimatePresence>
      </Card.Header>
      <Card.Content className="gap-4">
        <dl className="flex flex-col gap-3">
          <Row label={labels.market.openingPrice}>{formatTokenPrice(market.p0)}</Row>
          <Row label={labels.market.kLevel}>
            {labels.market.kLevelValue(formatKLevel(market.kBps), formatTokenPrice(market.k))}
          </Row>
          <AnimatePresence initial={false}>
            {settlement ? (
              <motion.div
                key="settle"
                animate={{ opacity: 1 }}
                initial={{ opacity: 0 }}
                transition={{ delay: duration.fast, duration: duration.slow, ease: ease.out }}
              >
                <Row label={labels.market.settlePrice}>
                  {formatTokenPrice(settlement.settlePrice)}
                </Row>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </dl>
        {market.chain ? <ClaimArea chain={market.chain} market={market} /> : null}
        {settlement?.proof ? (
          <>
            <Separator />
            <ProofSection market={market} proof={settlement.proof} />
          </>
        ) : null}
      </Card.Content>
    </Card>
  );
}
