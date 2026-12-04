"use client";

import { Button, Card, Description, FieldError, Label, NumberField } from "@heroui/react";
import { mergeSetInstructions, mintSetInstructions } from "@holyfake/client";
import { address } from "@solana/kit";
import { useState } from "react";
import { labels } from "@/data/labels";
import type { MarketChain } from "@/data/types";
import { formatTokens, formatUsdcExact, toMicroAmount } from "@/lib/amounts";
import { useMarketRead, useWalletRead } from "@/lib/chain-queries";
import type { FailureKind } from "@/lib/tx-errors";
import { useNow } from "@/lib/use-now";
import { TxFailureAlert } from "./wallet/tx-failure-alert";
import { toastSent, useTransaction } from "./wallet/use-transaction";
import { useWallet } from "./wallet/wallet-provider";

/**
 * Make sets from USDC while trading is open, and return sets for USDC until a result is proposed.
 * Shown only when one of the two applies.
 */
export function SetsCard({ chain }: { chain: MarketChain }) {
  const { account } = useWallet();
  const read = useMarketRead(chain);
  const wallet = useWalletRead();
  const now = useNow();
  const tx = useTransaction();
  const [value, setValue] = useState<number | undefined>(1);
  const [failure, setFailure] = useState<{ kind: FailureKind; spendsUsdc: boolean } | null>(null);

  const data = read.data;
  if (!account || !data || now === null || data.account.state.kind !== "open") return null;
  // Complete sets: the smallest of the three balances. Math.min does not take bigint.
  let sets = data.balances[0];
  for (const b of data.balances) if (b < sets) sets = b;
  const canMake = now >= data.account.openTs && now < data.account.closeTs;
  const canReturn = sets > 0n;
  if (!canMake && !canReturn) return null;

  const amount = toMicroAmount(value);
  const usdc = wallet.data?.usdc;
  const makeError = usdc !== undefined && amount > usdc;
  const returnError = amount > sets;
  // An error only when neither button can take this amount.
  const blocked = (!canMake || makeError) && (!canReturn || returnError);
  const error =
    value === undefined || amount === 0n
      ? labels.sets.errorRequired
      : !blocked
        ? null
        : canMake && usdc !== undefined
          ? labels.buy.errorBalance(formatUsdcExact(usdc))
          : labels.sets.errorMaxReturn(formatTokens(sets));

  const target = {
    market: address(chain.address),
    usdcMint: address(chain.usdcMint),
    programId: address(chain.programId),
  };

  const make = async () => {
    setFailure(null);
    const result = await tx.send((user) => mintSetInstructions({ ...target, user, amount }));
    if (result.ok) {
      toastSent(
        result.signature,
        labels.sets.made(formatTokens(amount)),
        labels.sets.madeBody(formatUsdcExact(amount)),
      );
    } else {
      setFailure({ kind: result.kind, spendsUsdc: true });
    }
  };

  const giveBack = async () => {
    setFailure(null);
    const result = await tx.send((user) => mergeSetInstructions({ ...target, user, amount }));
    if (result.ok) {
      toastSent(
        result.signature,
        labels.sets.returned(formatTokens(amount)),
        labels.sets.returnedBody(formatUsdcExact(amount)),
      );
    } else {
      setFailure({ kind: result.kind, spendsUsdc: false });
    }
  };

  return (
    <Card>
      <Card.Header>
        <Card.Title className="text-lg font-medium">{labels.sets.title}</Card.Title>
        <Card.Description>{labels.sets.help}</Card.Description>
      </Card.Header>
      <Card.Content className="gap-4">
        {canReturn ? <p className="tabular-nums">{labels.sets.held(formatTokens(sets))}</p> : null}
        <NumberField
          fullWidth
          formatOptions={{ maximumFractionDigits: 6 }}
          isInvalid={error !== null}
          minValue={0}
          validationBehavior="aria"
          value={value ?? Number.NaN}
          variant="secondary"
          onChange={(v) => setValue(Number.isNaN(v) ? undefined : v)}
        >
          <Label>{labels.sets.amountLabel}</Label>
          <NumberField.Group>
            <NumberField.DecrementButton />
            <NumberField.Input className="tabular-nums" />
            <NumberField.IncrementButton />
          </NumberField.Group>
          {error ? (
            <FieldError>{error}</FieldError>
          ) : (
            <Description>{labels.sets.amountHelp}</Description>
          )}
        </NumberField>
        {failure ? <TxFailureAlert kind={failure.kind} spendsUsdc={failure.spendsUsdc} /> : null}
        <div className="flex flex-col gap-2">
          {canMake ? (
            <Button
              fullWidth
              isDisabled={error !== null || makeError || !tx.ready}
              isPending={tx.pending}
              size="lg"
              variant="secondary"
              onPress={make}
            >
              {labels.sets.make(formatUsdcExact(amount))}
            </Button>
          ) : null}
          {canReturn ? (
            <Button
              fullWidth
              isDisabled={error !== null || returnError || !tx.ready}
              isPending={tx.pending}
              size="lg"
              variant="secondary"
              onPress={giveBack}
            >
              {labels.sets.giveBack(formatUsdcExact(amount))}
            </Button>
          ) : null}
        </div>
      </Card.Content>
    </Card>
  );
}
