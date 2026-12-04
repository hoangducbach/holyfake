"use client";

import { Button, Separator, toast } from "@heroui/react";
import { finalizeInstruction, redeemInstructions } from "@holyfake/client";
import { address } from "@solana/kit";
import { HandCoins } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { labels } from "@/data/labels";
import type { Market, MarketChain, Outcome } from "@/data/types";
import { formatUsdcExact } from "@/lib/amounts";
import { useMarketRead } from "@/lib/chain-queries";
import { outcomeOrder } from "@/lib/market";
import { exit } from "@/lib/motion";
import { type PositionStatus, positionStatus } from "@/lib/positions";
import { shareOfPosition } from "@/lib/share-card";
import { outcomeIndex } from "@/lib/trade";
import { useNow } from "@/lib/use-now";
import { ShareButton } from "./share-button";
import { useClock } from "./time";
import { failureText, toastSent, useTransaction } from "./wallet/use-transaction";

type Claimable = Extract<PositionStatus, { kind: "claimable" }>;

/**
 * Redeems one held outcome. When the challenge period is over but nobody has finalized the market
 * yet, the same transaction finalizes it first (anyone may), so a claim never waits on the backend.
 */
export function useClaim() {
  const tx = useTransaction();
  const claim = async (chain: MarketChain, outcome: Outcome, shares: bigint, status: Claimable) => {
    const market = address(chain.address);
    const programId = address(chain.programId);
    const result = await tx.send(async (user) => {
      const ixs = await redeemInstructions({
        user,
        market,
        usdcMint: address(chain.usdcMint),
        programId,
        outcome: outcomeIndex[outcome],
        amount: shares,
      });
      if (!status.finalize) return ixs;
      return [...ixs.slice(0, -1), finalizeInstruction({ market, programId }), ...ixs.slice(-1)];
    });
    if (result.ok) {
      toastSent(
        result.signature,
        labels.result.claimed(formatUsdcExact(status.amount)),
        labels.result.claimedBody,
      );
    } else {
      const text = failureText(result.kind, false);
      toast.danger(text.title, { description: text.body });
    }
    return result.ok;
  };
  return { claim, pending: tx.pending, ready: tx.ready };
}

export function ClaimButton({
  chain,
  outcome,
  shares,
  status,
  fullWidth = false,
  onClaimed,
}: {
  chain: MarketChain;
  outcome: Outcome;
  shares: bigint;
  status: Claimable;
  fullWidth?: boolean;
  /** Called once the claim went through. */
  onClaimed?: () => void;
}) {
  const { claim, pending, ready } = useClaim();
  const amount = formatUsdcExact(status.amount);
  return (
    <Button
      fullWidth={fullWidth}
      isDisabled={!ready}
      isPending={pending}
      size="lg"
      variant="primary"
      onPress={async () => {
        if (await claim(chain, outcome, shares, status)) onClaimed?.();
      }}
    >
      <HandCoins aria-hidden className="size-5" />
      {status.refund ? labels.result.claimRefund(amount) : labels.result.claimAmount(amount)}
    </Button>
  );
}

/** The claim part of the result card, from the wallet's balances and the market on chain. */
export function ClaimArea({ market, chain }: { market: Market; chain: MarketChain }) {
  const read = useMarketRead(chain);
  const now = useNow();
  const clock = useClock();
  // What each winning outcome paid, kept here because the claimed balance is gone after the refresh.
  const [won, setWon] = useState<Partial<Record<Outcome, bigint>>>({});
  if (!read.data || now === null) return null;
  const { account, balances } = read.data;

  const held = outcomeOrder
    .map((outcome) => {
      const shares = balances[outcomeIndex[outcome]];
      return { outcome, shares, status: positionStatus(account, outcome, shares, now) };
    })
    .filter((h) => h.shares > 0n);
  const claimedWins = outcomeOrder.filter(
    (outcome) => won[outcome] !== undefined && !held.some((h) => h.outcome === outcome),
  );
  if (held.length === 0 && claimedWins.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <Separator />
      {claimedWins.map((outcome) => (
        <ShareButton key={outcome} amount={won[outcome] ?? null} fullWidth market={market} />
      ))}
      {/* A claimed block fades out (faster than anything arrives) as the refreshed balance lands. */}
      <AnimatePresence initial={false}>
        {held.map(({ outcome, shares, status }, i) => {
          switch (status.kind) {
            case "claimable":
              return (
                <motion.div
                  key={outcome}
                  className="flex flex-col gap-3"
                  exit={{ opacity: 0, transition: exit }}
                >
                  <p>
                    {status.refund
                      ? labels.result.refund(formatUsdcExact(status.amount))
                      : labels.result.youWon(formatUsdcExact(status.amount))}
                  </p>
                  <ClaimButton
                    chain={chain}
                    fullWidth
                    outcome={outcome}
                    shares={shares}
                    status={status}
                    onClaimed={() => {
                      if (shareOfPosition(status))
                        setWon((w) => ({ ...w, [outcome]: status.amount }));
                    }}
                  />
                  {shareOfPosition(status) ? (
                    <ShareButton amount={status.amount} fullWidth market={market} />
                  ) : null}
                </motion.div>
              );
            case "challenge":
              return status.winning ? (
                <div key={outcome} className="flex flex-col gap-3">
                  <Button fullWidth isDisabled size="lg" variant="primary">
                    <HandCoins aria-hidden className="size-5" />
                    {labels.result.claim}
                  </Button>
                  <p className="text-sm">
                    {labels.result.claimsOpenAt(clock(status.claimsOpenTs))}
                  </p>
                </div>
              ) : (
                <p key={outcome} className="text-muted">
                  {labels.result.youLost(labels.outcome.name(outcome))}
                </p>
              );
            case "review":
              // One notice for the market, not one per outcome held.
              return i > 0 ? null : (
                <div key={outcome} className="flex flex-col gap-3">
                  <Button fullWidth isDisabled size="lg" variant="primary">
                    <HandCoins aria-hidden className="size-5" />
                    {labels.result.claim}
                  </Button>
                  <p className="text-sm">{labels.result.claimsPaused}</p>
                </div>
              );
            case "lost":
              return (
                <p key={outcome} className="text-muted">
                  {labels.result.youLost(labels.outcome.name(outcome))}
                </p>
              );
            default:
              return null;
          }
        })}
      </AnimatePresence>
    </div>
  );
}
