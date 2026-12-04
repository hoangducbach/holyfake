"use client";

import { Button, Card, Disclosure, Link, Separator } from "@heroui/react";
import { HandCoins } from "lucide-react";
import type { ReactNode } from "react";
import { labels } from "@/data/labels";
import type { Market, Position, Proof } from "@/data/types";
import { formatKLevel, formatTokenPrice, formatUsdc } from "@/lib/format";
import type { PositionStatus } from "@/lib/positions";
import { OutcomeChip } from "./outcome";
import { ShareButton } from "./share-button";
import { useClock } from "./time";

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
            {proof.candlesUrl ? (
              <ProofRow label={labels.result.candles}>
                <ExternalLink href={proof.candlesUrl} />
              </ProofRow>
            ) : null}
            {proof.proofUrl ? (
              <ProofRow label={labels.result.proofFile}>
                <ExternalLink href={proof.proofUrl} />
              </ProofRow>
            ) : null}
            {proof.proofHash ? (
              <ProofRow label={labels.result.proofHash}>{proof.proofHash}</ProofRow>
            ) : null}
            {proof.openProofHash ? (
              <ProofRow label={labels.result.openProofHash}>{proof.openProofHash}</ProofRow>
            ) : null}
            {proof.proposeTx ? (
              <ProofRow label={labels.result.proposeTx}>
                <ExternalLink
                  href={`https://explorer.solana.com/tx/${proof.proposeTx}?cluster=devnet`}
                />
              </ProofRow>
            ) : null}
            <ProofRow label={labels.result.pool}>{market.poolAddress}</ProofRow>
            <ProofRow label={labels.result.tokenMint}>{market.token.address}</ProofRow>
            {proof.marketAddress ? (
              <ProofRow label={labels.result.marketAccount}>{proof.marketAddress}</ProofRow>
            ) : null}
            {proof.vaultAddress ? (
              <ProofRow label={labels.result.vault}>{proof.vaultAddress}</ProofRow>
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

function ClaimArea({
  market,
  position,
  status,
}: {
  market: ClosedMarket;
  position: Position;
  status: PositionStatus;
}) {
  const clock = useClock();
  switch (status.kind) {
    case "claimable":
      return (
        <div className="flex flex-col gap-3">
          <p>
            {status.refund
              ? labels.result.refund(formatUsdc(status.amount))
              : labels.result.youWon(formatUsdc(status.amount))}
          </p>
          <Button fullWidth size="lg" variant="primary">
            <HandCoins aria-hidden className="size-5" />
            {status.refund
              ? labels.result.claimRefund(formatUsdc(status.amount))
              : labels.result.claimAmount(formatUsdc(status.amount))}
          </Button>
          {market.state === "finalized" &&
          market.settlement.outcome === "fake" &&
          position.outcome === "fake" ? (
            <ShareButton amount={status.amount} fullWidth market={market} position={position} />
          ) : null}
        </div>
      );
    case "challenge":
      return (
        <div className="flex flex-col gap-3">
          <Button fullWidth isDisabled size="lg" variant="primary">
            <HandCoins aria-hidden className="size-5" />
            {labels.result.claim}
          </Button>
          <p className="text-sm">{labels.result.claimsOpenAt(clock(status.claimsOpenTs))}</p>
        </div>
      );
    case "review":
      return (
        <div className="flex flex-col gap-3">
          <Button fullWidth isDisabled size="lg" variant="primary">
            <HandCoins aria-hidden className="size-5" />
            {labels.result.claim}
          </Button>
          <p className="text-sm">{labels.result.claimsPaused}</p>
        </div>
      );
    case "lost":
      return (
        <p className="text-muted">{labels.result.youLost(labels.outcome.name(position.outcome))}</p>
      );
    case "open":
      return null;
  }
}

/** After the deadline: what happened, the numbers behind it, the claim, and the proof. */
export function ResultCard({
  market,
  holding,
}: {
  market: ClosedMarket;
  holding: { position: Position; status: PositionStatus } | null;
}) {
  const settlement =
    market.state === "proposed" || market.state === "finalized" ? market.settlement : null;

  return (
    <Card className="gap-4">
      <Card.Header className="gap-3">
        <Card.Title className="text-lg font-medium">{labels.result.title}</Card.Title>
        {settlement ? <OutcomeChip pick={settlement.outcome} size="lg" /> : null}
      </Card.Header>
      <Card.Content className="gap-4">
        <dl className="flex flex-col gap-3">
          <Row label={labels.market.openingPrice}>{formatTokenPrice(market.p0)}</Row>
          <Row label={labels.market.kLevel}>
            {labels.market.kLevelValue(formatKLevel(market.kBps), formatTokenPrice(market.k))}
          </Row>
          {settlement ? (
            <Row label={labels.market.settlePrice}>{formatTokenPrice(settlement.settlePrice)}</Row>
          ) : null}
        </dl>
        {holding ? (
          <>
            <Separator />
            <ClaimArea market={market} position={holding.position} status={holding.status} />
          </>
        ) : null}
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
