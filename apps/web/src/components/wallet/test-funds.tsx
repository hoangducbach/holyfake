"use client";

import { Alert, Button, Link, toast } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { Droplets } from "lucide-react";
import { useState } from "react";
import { labels } from "@/data/labels";
import { formatSol, formatUsdcExact } from "@/lib/amounts";
import { requestTestFunds } from "@/lib/api";
import {
  LOW_LAMPORTS,
  LOW_USDC,
  refreshAfterTransaction,
  useWalletRead,
} from "@/lib/chain-queries";
import { formatTimeLeft } from "@/lib/format";
import { toastSent } from "./use-transaction";
import { useWallet } from "./wallet-provider";

const SOL_FAUCET = "https://faucet.solana.com";

/** Calls the API faucet for the connected wallet and says how it went in a Toast. */
export function useTestFunds() {
  const { account } = useWallet();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);

  const request = async () => {
    if (!account) return;
    setPending(true);
    const result = await requestTestFunds(account.address);
    setPending(false);
    switch (result.kind) {
      case "sent": {
        const usdc = formatUsdcExact(BigInt(Math.round(result.amountUsdc * 1e6)));
        const sol =
          result.amountSol === null ? null : formatSol(BigInt(Math.round(result.amountSol * 1e9)));
        toastSent(result.signature, labels.funds.sent, labels.funds.sentBody(usdc, sol));
        refreshAfterTransaction(client);
        return;
      }
      case "rateLimited":
        toast.warning(labels.funds.rateLimited, {
          description: labels.funds.rateLimitedBody(formatTimeLeft(result.retryAfterSec)),
        });
        return;
      case "off":
        toast.danger(labels.funds.off, { description: labels.funds.offBody });
        return;
      case "failed":
        toast.danger(labels.funds.failed, { description: labels.funds.failedBody });
        return;
    }
  };

  return { request, pending };
}

export function GetFundsButton({ fullWidth = false }: { fullWidth?: boolean }) {
  const { request, pending } = useTestFunds();
  return (
    <Button
      fullWidth={fullWidth}
      isPending={pending}
      size="lg"
      variant="secondary"
      onPress={request}
    >
      <Droplets aria-hidden className="size-4" />
      {labels.funds.get}
    </Button>
  );
}

/** Shown on a market page when the wallet cannot trade for lack of test USDC or SOL. */
export function LowFundsNotice() {
  const wallet = useWalletRead();
  if (!wallet.data) return null;
  const lowUsdc = wallet.data.usdc < LOW_USDC;
  const lowSol = wallet.data.lamports < LOW_LAMPORTS;
  if (!lowUsdc && !lowSol) return null;
  return (
    <Alert status="warning">
      <Alert.Indicator />
      <Alert.Content className="gap-2">
        <Alert.Title>{labels.funds.lowTitle}</Alert.Title>
        <Alert.Description>
          {[lowUsdc ? labels.funds.lowUsdc : null, lowSol ? labels.funds.lowSol : null]
            .filter(Boolean)
            .join(" ")}
        </Alert.Description>
        <div className="flex flex-wrap items-center gap-4">
          <GetFundsButton />
          {lowSol ? (
            <Link href={SOL_FAUCET} rel="noopener noreferrer" target="_blank">
              {labels.funds.solFaucet}
              <Link.Icon aria-hidden />
            </Link>
          ) : null}
        </div>
      </Alert.Content>
    </Alert>
  );
}
