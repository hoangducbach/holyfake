"use client";

import {
  Alert,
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
  Skeleton,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import { buyInstructions, buyPumpedInstructions } from "@holyfake/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { address } from "@solana/kit";
import { Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { labels } from "@/data/labels";
import type { MarketChain, OutcomePrices, Pick } from "@/data/types";
import { formatTokens, formatUsdcExact, toMicroAmount } from "@/lib/amounts";
import type { MarketRead } from "@/lib/chain";
import { useMarketRead, useWalletRead } from "@/lib/chain-queries";
import { formatPrice, formatPriceCompact } from "@/lib/format";
import { pickOrder, pickPrice } from "@/lib/market";
import {
  type BuyPlan,
  DEFAULT_SLIPPAGE_BPS,
  planBuy,
  requote,
  SLIPPAGE_CHOICES_BPS,
} from "@/lib/trade";
import type { FailureKind } from "@/lib/tx-errors";
import { InfoTip } from "./info-tip";
import { Arrive, LiveValue, type Tone } from "./motion";
import { OutcomeIcon } from "./outcome";
import { ResponsiveDialog } from "./responsive-dialog";
import { TxFailureAlert } from "./wallet/tx-failure-alert";
import { toastSent, useTransaction } from "./wallet/use-transaction";
import { useWallet } from "./wallet/wallet-provider";

const FORM_ID = "buy-form";

const buySchema = z.object({
  pick: z.enum(["miss", "hold", "fake", "touch"]),
  amount: z.number({ error: labels.buy.errorRequired }).min(1, { error: labels.buy.errorMin }),
});

type BuyForm = z.infer<typeof buySchema>;
const defaultValues: BuyForm = { pick: "fake", amount: 10 };

const lmsrState = (read: MarketRead) => ({
  q: read.account.q,
  b: read.account.b,
  feeBps: read.feeBps,
});

function PriceRows({ prices, onBuy }: { prices: OutcomePrices; onBuy?: (p: Pick) => void }) {
  return (
    <>
      <p className="text-sm text-muted">{labels.market.pricesUnit}</p>
      <ul className="flex flex-col">
        {pickOrder.map((p, i) => (
          <li key={p} className="flex flex-col">
            {i > 0 ? <Separator /> : null}
            <div className="flex min-h-14 items-center gap-3 py-3">
              <OutcomeIcon className="size-5" pick={p} />
              <div className="flex min-w-0 flex-1 items-center gap-1">
                <span className="truncate">{labels.outcome.name(p)}</span>
                <InfoTip label={labels.outcome.about(p)}>{labels.outcome.pays(p)}</InfoTip>
              </div>
              <LiveValue
                className="text-lg font-semibold tabular-nums"
                text={formatPriceCompact(pickPrice(prices, p))}
                value={pickPrice(prices, p)}
              />
              {onBuy ? (
                <Button
                  aria-label={labels.outcome.buy(p)}
                  className="shrink-0"
                  size="lg"
                  variant={p === "touch" ? "secondary" : "tertiary"}
                  onPress={() => onBuy(p)}
                >
                  {labels.outcome.buyShort}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The outcomes with their prices, one buy button each, and the buy dialog they open. */
export function BuyPanel({ prices, chain }: { prices: OutcomePrices; chain: MarketChain | null }) {
  return (
    <Card>
      <Card.Header className="flex-row items-center justify-between gap-2">
        <Card.Title className="text-lg font-medium">{labels.market.prices}</Card.Title>
        <InfoTip label={labels.market.aboutPrices}>{labels.market.pricesHelp}</InfoTip>
      </Card.Header>
      <Card.Content className="gap-2">
        {chain ? (
          <BuyFlow chain={chain} prices={prices} />
        ) : (
          <>
            <PriceRows prices={prices} />
            <p className="text-sm text-muted">{labels.buy.notOpen}</p>
          </>
        )}
      </Card.Content>
    </Card>
  );
}

function SummaryRow({
  label,
  value,
  sub,
  tone = "quiet",
}: {
  label: React.ReactNode;
  value: string;
  sub: string[];
  tone?: Tone;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="flex items-center gap-2 text-sm text-muted [.light_&]:text-foreground">
        {label}
      </dt>
      <dd className="flex flex-col">
        <LiveValue
          className="self-start text-2xl font-semibold tabular-nums"
          text={value}
          tone={tone}
        />
        {sub.map((line) => (
          <span key={line} className="text-sm text-muted [.light_&]:text-foreground">
            {line}
          </span>
        ))}
      </dd>
    </div>
  );
}

function BuyFlow({ prices, chain }: { prices: OutcomePrices; chain: MarketChain }) {
  const { account, openConnect } = useWallet();
  const marketRead = useMarketRead(chain);
  const walletRead = useWalletRead();
  const tx = useTransaction();
  const [isOpen, setOpen] = useState(false);
  const [slippageBps, setSlippageBps] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  // The state the dialog quotes from: read when it opens, so what is shown is what gets signed.
  const [snapshot, setSnapshot] = useState<MarketRead | null>(null);
  const [failure, setFailure] = useState<FailureKind | null>(null);
  const [moved, setMoved] = useState<{ newCost: bigint; limit: bigint } | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<BuyForm>({ resolver: zodResolver(buySchema), mode: "onChange", defaultValues });
  const pick = useWatch({ control, name: "pick" });
  const amount = useWatch({ control, name: "amount" });
  const budget = errors.amount ? 0n : toMicroAmount(amount);

  const plan: BuyPlan | null = useMemo(
    () =>
      snapshot && budget > 0n
        ? planBuy(lmsrState(snapshot), snapshot.maxTradeAmount, pick, budget, slippageBps)
        : null,
    [snapshot, budget, pick, slippageBps],
  );
  const usdc = walletRead.data?.usdc;
  const balanceError =
    account && usdc !== undefined && budget > usdc
      ? labels.buy.errorBalance(formatUsdcExact(usdc))
      : null;
  const capped = plan !== null && snapshot !== null && plan.amount === snapshot.maxTradeAmount;

  const openFor = (p: Pick) => {
    setValue("pick", p);
    setFailure(null);
    setMoved(null);
    setSnapshot(marketRead.data ?? null);
    setOpen(true);
    void marketRead.refetch().then((r) => {
      if (r.data) setSnapshot(r.data);
    });
  };

  const onSubmit = handleSubmit(async () => {
    if (!plan || balanceError) return;
    setFailure(null);
    setMoved(null);
    const target = {
      market: address(chain.address),
      usdcMint: address(chain.usdcMint),
      programId: address(chain.programId),
    };
    const [first, second] = plan.legs;
    if (!first) return;
    const result = await tx.send((user) =>
      plan.pick === "touch" && second
        ? buyPumpedInstructions({
            ...target,
            user,
            amount: plan.amount,
            maxCostHold: first.maxCost,
            maxCostFake: second.maxCost,
          })
        : buyInstructions({
            ...target,
            user,
            outcome: first.outcome,
            amount: plan.amount,
            maxCost: first.maxCost,
          }),
    );
    if (result.ok) {
      setOpen(false);
      toastSent(
        result.signature,
        labels.buy.bought(formatTokens(plan.amount), plan.pick),
        labels.buy.boughtBody(formatUsdcExact(plan.total)),
      );
      return;
    }
    if (result.kind === "priceMoved") {
      // Show what the same tokens cost now, and quote again from the new state.
      const fresh = await marketRead.refetch();
      if (fresh.data) {
        setMoved({ newCost: requote(lmsrState(fresh.data), plan), limit: plan.maxCost });
        setSnapshot(fresh.data);
        return;
      }
    }
    setFailure(result.kind);
  });

  return (
    <>
      <PriceRows prices={prices} onBuy={openFor} />
      <ResponsiveDialog
        footer={
          <>
            <Button size="lg" slot="close" variant="tertiary">
              {labels.buy.cancel}
            </Button>
            {account ? (
              <Button
                form={FORM_ID}
                isDisabled={!plan || balanceError !== null || !tx.ready}
                isPending={tx.pending}
                size="lg"
                type="submit"
                variant="primary"
              >
                {labels.buy.sign}
              </Button>
            ) : (
              <Button size="lg" variant="primary" onPress={openConnect}>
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
                <Description>{labels.market.pricesUnit}</Description>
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
                          {formatPriceCompact(pickPrice(prices, p))}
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
            render={({ field, fieldState }) => {
              const message =
                fieldState.error?.message ??
                balanceError ??
                (snapshot && budget > 0n && !plan ? labels.buy.tooSmall : null);
              return (
                <NumberField
                  fullWidth
                  formatOptions={{ maximumFractionDigits: 6 }}
                  isInvalid={message !== null}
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
                  {message ? (
                    <FieldError>{message}</FieldError>
                  ) : (
                    <Description>{capped ? labels.buy.capped : labels.buy.amountHelp}</Description>
                  )}
                </NumberField>
              );
            }}
          />

          <div className="flex flex-col gap-2">
            <Label id="slippage-label">{labels.buy.slippageLabel}</Label>
            <ToggleButtonGroup
              aria-labelledby="slippage-label"
              disallowEmptySelection
              selectedKeys={[String(slippageBps)]}
              selectionMode="single"
              onSelectionChange={(keys) => {
                const [key] = [...keys];
                if (key !== undefined) setSlippageBps(Number(key));
              }}
            >
              {SLIPPAGE_CHOICES_BPS.map((bps, i) => (
                <ToggleButton key={bps} className="min-h-11" id={String(bps)}>
                  {i > 0 ? <ToggleButtonGroup.Separator /> : null}
                  {labels.buy.slippage(bps)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <Description>{labels.buy.slippageHelp}</Description>
          </div>

          <Arrive show={moved !== null}>
            {moved ? (
              <Alert status="warning">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{labels.buy.priceMovedTitle}</Alert.Title>
                  <Alert.Description>
                    {labels.buy.priceMovedBody(
                      formatUsdcExact(moved.newCost),
                      formatUsdcExact(moved.limit),
                    )}
                  </Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
          </Arrive>
          {failure ? <TxFailureAlert kind={failure} spendsUsdc /> : null}
          {!snapshot && marketRead.isError ? <TxFailureAlert kind="network" spendsUsdc /> : null}

          <Card variant="secondary">
            {snapshot === null ? (
              <div aria-busy="true" className="flex flex-col gap-4">
                <span className="sr-only" role="status">
                  {labels.buy.loadingQuote}
                </span>
                <Skeleton className="h-16 rounded-md" />
                <Skeleton className="h-16 rounded-md" />
                <Skeleton className="h-16 rounded-md" />
              </div>
            ) : (
              <dl className="flex flex-col gap-4">
                <SummaryRow
                  label={labels.buy.youGet}
                  sub={[]}
                  value={labels.buy.tokens(formatTokens(plan?.amount ?? 0n), pick)}
                />
                <Separator />
                <SummaryRow
                  label={labels.buy.youPay}
                  // After a re-quote (AC19) the new cost is the number to read: tint it warning.
                  tone={moved ? "attention" : "quiet"}
                  sub={
                    plan
                      ? [
                          labels.buy.feeIncluded(formatUsdcExact(plan.fee)),
                          labels.buy.atMost(formatUsdcExact(plan.maxCost)),
                        ]
                      : []
                  }
                  value={formatUsdcExact(plan?.total ?? 0n)}
                />
                <Separator />
                <SummaryRow
                  label={
                    <>
                      <OutcomeIcon pick={pick} />
                      {labels.buy.getIfRight(pick)}
                    </>
                  }
                  sub={[labels.buy.priceNow(formatPrice(pickPrice(prices, pick)))]}
                  value={formatUsdcExact(plan?.payout ?? 0n)}
                />
              </dl>
            )}
          </Card>
        </Form>
      </ResponsiveDialog>
    </>
  );
}
