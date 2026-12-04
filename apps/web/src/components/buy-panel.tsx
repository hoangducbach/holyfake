"use client";

import {
  Button,
  Card,
  Description,
  FieldError,
  Form,
  Label,
  NumberField,
  Radio,
  RadioGroup,
  Separator,
} from "@heroui/react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Wallet } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { labels } from "@/data/labels";
import type { OutcomePrices, Pick } from "@/data/types";
import { formatCents, formatUsdc } from "@/lib/format";
import { pickOrder } from "@/lib/market";
import { pickPrice, quoteBuy } from "@/lib/quote";
import { InfoTip } from "./info-tip";
import { OutcomeIcon } from "./outcome";
import { ResponsiveDialog } from "./responsive-dialog";

type Props = {
  prices: OutcomePrices;
  liquidityB: string;
  feeBps: number;
  maxTradeUsdc: number;
  walletConnected: boolean;
};

const FORM_ID = "buy-form";

function buySchema(max: number) {
  return z.object({
    pick: z.enum(["miss", "hold", "fake", "touch"]),
    amount: z
      .number({ error: labels.buy.errorRequired })
      .min(1, { error: labels.buy.errorMin })
      .max(max, { error: labels.buy.errorMax(formatUsdc(max)) }),
  });
}

type BuyForm = z.infer<ReturnType<typeof buySchema>>;
const defaultValues: BuyForm = { pick: "fake", amount: 25 };

/** The outcomes with their prices, one buy button each, and the buy dialog they open. */
export function BuyPanel({ prices, liquidityB, feeBps, maxTradeUsdc, walletConnected }: Props) {
  const [isOpen, setOpen] = useState(false);
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<BuyForm>({
    resolver: zodResolver(buySchema(maxTradeUsdc)),
    mode: "onTouched",
    defaultValues,
  });
  const pick = useWatch({ control, name: "pick" });
  const amount = useWatch({ control, name: "amount" });
  const quote = quoteBuy({
    prices,
    b: Number(liquidityB),
    feeBps,
    pick,
    // No quote for an amount that cannot be bought.
    amountUsdc: errors.amount ? 0 : (amount ?? 0),
  });

  const openFor = (p: Pick) => {
    setValue("pick", p);
    setOpen(true);
  };

  const onSubmit = handleSubmit(() => {
    // Signing is wired in a later phase; the form has done its job once the amount is valid.
    setOpen(false);
  });

  return (
    <Card>
      <Card.Header className="flex-row items-center justify-between gap-2">
        <Card.Title className="text-lg font-medium">{labels.market.prices}</Card.Title>
        <InfoTip label={labels.market.aboutPrices}>{labels.market.pricesHelp}</InfoTip>
      </Card.Header>
      <Card.Content>
        <ul className="flex flex-col">
          {pickOrder.map((p, i) => (
            <li key={p} className="flex flex-col">
              {i > 0 ? <Separator /> : null}
              <div className="flex items-center gap-3 py-3">
                <OutcomeIcon className="size-5" pick={p} />
                <div className="flex min-w-0 flex-1 items-center gap-1">
                  <span className="truncate">{labels.outcome.name(p)}</span>
                  <InfoTip label={labels.outcome.about(p)}>{labels.outcome.pays(p)}</InfoTip>
                </div>
                <span className="text-lg font-semibold tabular-nums">
                  {formatCents(pickPrice(prices, p))}
                </span>
                <Button
                  aria-label={labels.outcome.buy(p)}
                  className="shrink-0"
                  size="lg"
                  variant={p === "touch" ? "secondary" : "tertiary"}
                  onPress={() => openFor(p)}
                >
                  {labels.outcome.buyShort}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card.Content>

      <ResponsiveDialog
        footer={
          <>
            <Button size="lg" slot="close" variant="tertiary">
              {labels.buy.cancel}
            </Button>
            {walletConnected ? (
              <Button form={FORM_ID} size="lg" type="submit" variant="primary">
                {labels.buy.sign}
              </Button>
            ) : (
              <Button size="lg" variant="primary">
                <Wallet aria-hidden className="size-4" />
                {labels.buy.connectWallet}
              </Button>
            )}
          </>
        }
        heading={labels.buy.title(pick)}
        isOpen={isOpen}
        onOpenChange={setOpen}
      >
        <Form className="flex flex-col gap-6" id={FORM_ID} onSubmit={onSubmit}>
          <Controller
            control={control}
            name="pick"
            render={({ field }) => (
              <RadioGroup
                name={field.name}
                value={field.value}
                variant="secondary"
                onChange={(v) => field.onChange(v as Pick)}
              >
                <Label>{labels.buy.pickLabel}</Label>
                <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                  {pickOrder.map((p) => (
                    <Radio key={p} value={p}>
                      <Radio.Content className="min-h-11 w-full items-center">
                        <Radio.Control>
                          <Radio.Indicator />
                        </Radio.Control>
                        <OutcomeIcon pick={p} />
                        <span className="flex-1">{labels.outcome.name(p)}</span>
                        <span className="tabular-nums text-muted">
                          {formatCents(pickPrice(prices, p))}
                        </span>
                      </Radio.Content>
                    </Radio>
                  ))}
                </div>
              </RadioGroup>
            )}
          />

          <Controller
            control={control}
            name="amount"
            render={({ field, fieldState }) => (
              <NumberField
                fullWidth
                formatOptions={{ maximumFractionDigits: 2 }}
                isInvalid={fieldState.invalid}
                minValue={0}
                name={field.name}
                validationBehavior="aria"
                value={field.value ?? Number.NaN}
                variant="secondary"
                onBlur={field.onBlur}
                onChange={(v) => field.onChange(Number.isNaN(v) ? undefined : v)}
              >
                <Label>{labels.buy.amountLabel}</Label>
                <NumberField.Group>
                  <NumberField.DecrementButton />
                  <NumberField.Input className="tabular-nums" />
                  <NumberField.IncrementButton />
                </NumberField.Group>
                {fieldState.error ? (
                  <FieldError>{fieldState.error.message}</FieldError>
                ) : (
                  <Description>{labels.buy.amountHelp(formatUsdc(maxTradeUsdc))}</Description>
                )}
              </NumberField>
            )}
          />

          <Card variant="secondary">
            <dl className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <dt className="text-sm text-muted">{labels.buy.payAtMost}</dt>
                <dd className="flex flex-col">
                  <span className="text-2xl font-semibold tabular-nums">
                    {formatUsdc(quote.maxCost)}
                  </span>
                  <span className="text-sm text-muted">
                    {labels.buy.feeIncluded(formatUsdc(quote.fee))}
                  </span>
                </dd>
              </div>
              <Separator />
              <div className="flex flex-col gap-1">
                <dt className="flex items-center gap-2 text-sm text-muted">
                  <OutcomeIcon pick={pick} />
                  {labels.buy.getIfRight(pick)}
                </dt>
                <dd className="flex flex-col">
                  <span className="text-2xl font-semibold tabular-nums">
                    {formatUsdc(quote.payout)}
                  </span>
                  <span className="text-sm text-muted">
                    {labels.buy.priceNow(formatCents(quote.price))}
                  </span>
                </dd>
              </div>
            </dl>
          </Card>
        </Form>
      </ResponsiveDialog>
    </Card>
  );
}
