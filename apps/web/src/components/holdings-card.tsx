"use client";

import {
  Button,
  Card,
  Description,
  FieldError,
  Form,
  Label,
  NumberField,
  Separator,
} from "@heroui/react";
import { sellInstructions } from "@holyfake/client";
import { address } from "@solana/kit";
import { useMemo, useState } from "react";
import { labels } from "@/data/labels";
import type { MarketChain, Outcome } from "@/data/types";
import { formatTokens, formatUsdcExact, toMicroAmount } from "@/lib/amounts";
import type { MarketRead } from "@/lib/chain";
import { useMarketRead } from "@/lib/chain-queries";
import { outcomeOrder } from "@/lib/market";
import { DEFAULT_SLIPPAGE_BPS, outcomeIndex, planSell } from "@/lib/trade";
import type { FailureKind } from "@/lib/tx-errors";
import { useNow } from "@/lib/use-now";
import { Arrive, LiveValue } from "./motion";
import { OutcomeIcon } from "./outcome";
import { ResponsiveDialog } from "./responsive-dialog";
import { TxFailureAlert } from "./wallet/tx-failure-alert";
import { toastSent, useTransaction } from "./wallet/use-transaction";
import { useWallet } from "./wallet/wallet-provider";

const FORM_ID = "sell-form";

const micro = (n: bigint) => Number(n) / 1e6;

/** The wallet's tokens in an open market, each with a Sell button. Hidden when it holds none. */
export function HoldingsCard({ chain }: { chain: MarketChain }) {
  const { account } = useWallet();
  const read = useMarketRead(chain);
  const [selling, setSelling] = useState<Outcome | null>(null);
  const now = useNow();
  const data = read.data;
  const show = Boolean(
    account && data?.account.state.kind === "open" && data.balances.some((b) => b > 0n),
  );
  // The card arrives when the first trade lands and leaves when the last token is sold.
  return (
    <Arrive show={show}>
      {show && data ? (
        <HoldingsList
          balances={data.balances}
          chain={chain}
          selling={selling}
          trading={now !== null && now < data.account.closeTs}
          onSell={setSelling}
        />
      ) : null}
    </Arrive>
  );
}

function HoldingsList({
  chain,
  balances,
  trading,
  selling,
  onSell,
}: {
  chain: MarketChain;
  balances: MarketRead["balances"];
  trading: boolean;
  selling: Outcome | null;
  onSell: (o: Outcome | null) => void;
}) {
  return (
    <Card>
      <Card.Header>
        <Card.Title className="text-lg font-medium">{labels.holding.title}</Card.Title>
      </Card.Header>
      <Card.Content>
        <ul className="flex flex-col">
          {outcomeOrder
            .filter((o) => balances[outcomeIndex[o]] > 0n)
            .map((o, i) => {
              const held = balances[outcomeIndex[o]];
              return (
                <li key={o} className="flex flex-col">
                  {i > 0 ? <Separator /> : null}
                  <div className="flex min-h-14 items-center gap-3 py-3">
                    <OutcomeIcon className="size-5" pick={o} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span>{labels.outcome.name(o)}</span>
                      <LiveValue
                        className="self-start font-semibold tabular-nums"
                        text={labels.holding.tokens(formatTokens(held))}
                        value={Number(held)}
                      />
                      <span className="text-sm text-muted tabular-nums">
                        {labels.holding.paysIfRight(formatUsdcExact(held))}
                      </span>
                    </div>
                    {trading ? (
                      <Button
                        aria-label={labels.holding.sellAria(o)}
                        className="shrink-0"
                        size="lg"
                        variant="tertiary"
                        onPress={() => onSell(o)}
                      >
                        {labels.holding.sell}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
        </ul>
      </Card.Content>
      {selling ? (
        <SellDialog
          key={selling}
          chain={chain}
          held={balances[outcomeIndex[selling]]}
          outcome={selling}
          onClose={() => onSell(null)}
        />
      ) : null}
    </Card>
  );
}

function SellDialog({
  chain,
  outcome,
  held,
  onClose,
}: {
  chain: MarketChain;
  outcome: Outcome;
  held: bigint;
  onClose: () => void;
}) {
  const read = useMarketRead(chain);
  const tx = useTransaction();
  const [value, setValue] = useState<number | undefined>(micro(held));
  const [failure, setFailure] = useState<FailureKind | null>(null);
  const amount = toMicroAmount(value);

  const plan = useMemo(() => {
    const data = read.data;
    if (!data || amount === 0n || amount > held) return null;
    const state = { q: data.account.q, b: data.account.b, feeBps: data.feeBps };
    return planSell(state, outcome, amount, DEFAULT_SLIPPAGE_BPS);
  }, [read.data, amount, held, outcome]);

  const error =
    value === undefined
      ? labels.sell.errorRequired
      : amount > held
        ? labels.sell.errorMax(formatTokens(held))
        : read.data && !plan
          ? labels.sell.nothingBack
          : null;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    setFailure(null);
    const result = await tx.send((user) =>
      sellInstructions({
        user,
        market: address(chain.address),
        usdcMint: address(chain.usdcMint),
        programId: address(chain.programId),
        outcome: outcomeIndex[outcome],
        amount: plan.amount,
        minReturn: plan.minReturn,
      }),
    );
    if (result.ok) {
      onClose();
      toastSent(
        result.signature,
        labels.sell.sold(formatTokens(plan.amount), outcome),
        labels.sell.soldBody(formatUsdcExact(plan.net)),
      );
    } else {
      setFailure(result.kind);
    }
  };

  return (
    <ResponsiveDialog
      footer={
        <>
          <Button size="lg" slot="close" variant="tertiary">
            {labels.buy.cancel}
          </Button>
          <Button
            form={FORM_ID}
            isDisabled={!plan || !tx.ready}
            isPending={tx.pending}
            size="lg"
            type="submit"
            variant="primary"
          >
            {labels.buy.sign}
          </Button>
        </>
      }
      heading={labels.sell.title(outcome)}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Form className="flex flex-col gap-6" id={FORM_ID} onSubmit={onSubmit}>
        <NumberField
          fullWidth
          formatOptions={{ maximumFractionDigits: 6 }}
          isInvalid={error !== null}
          maxValue={micro(held)}
          minValue={0}
          validationBehavior="aria"
          value={value ?? Number.NaN}
          variant="secondary"
          onChange={(v) => setValue(Number.isNaN(v) ? undefined : v)}
        >
          <Label>{labels.sell.amountLabel}</Label>
          <NumberField.Group>
            <NumberField.DecrementButton />
            <NumberField.Input className="tabular-nums" />
            <NumberField.IncrementButton />
          </NumberField.Group>
          {error ? (
            <FieldError>{error}</FieldError>
          ) : (
            <Description>{labels.sell.amountHelp(formatTokens(held))}</Description>
          )}
        </NumberField>

        {failure ? <TxFailureAlert kind={failure} spendsUsdc={false} /> : null}

        <Card variant="secondary">
          <dl className="flex flex-col gap-1">
            <dt className="text-sm text-muted">{labels.sell.youGetAtLeast}</dt>
            <dd className="flex flex-col">
              <span className="text-2xl font-semibold tabular-nums">
                {formatUsdcExact(plan?.minReturn ?? 0n)}
              </span>
              {plan ? (
                <span className="text-sm text-muted">
                  {labels.sell.quote(formatUsdcExact(plan.net), formatUsdcExact(plan.fee))}
                </span>
              ) : null}
            </dd>
          </dl>
        </Card>
      </Form>
    </ResponsiveDialog>
  );
}
