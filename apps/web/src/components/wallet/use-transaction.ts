"use client";

import { toast } from "@heroui/react";
import type { Instruction, Signature, TransactionSigner } from "@solana/kit";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { labels } from "@/data/labels";
import { explorerTxUrl } from "@/lib/chain";
import { refreshAfterTransaction } from "@/lib/chain-queries";
import { signAndConfirm } from "@/lib/send";
import { classifyFailure, type FailureKind } from "@/lib/tx-errors";
import { useWallet } from "./wallet-provider";

export type TxResult = { ok: true; signature: Signature } | { ok: false; kind: FailureKind };

/** The words for a failure. "Not enough tokens" means USDC when the flow spends USDC. */
export function failureText(kind: FailureKind, spendsUsdc: boolean) {
  const { failure } = labels.tx;
  if (kind === "noTokens" && spendsUsdc) return failure.noUsdc;
  return failure[kind];
}

/** Whether "Get test funds" helps with this failure. */
export function fundsHelp(kind: FailureKind, spendsUsdc: boolean): boolean {
  return kind === "noSol" || (kind === "noTokens" && spendsUsdc);
}

/** A success Toast with the explorer link behind a "View transaction" button. */
export function toastSent(signature: string, title: string, description: string) {
  toast.success(title, {
    description,
    timeout: 8_000,
    actionProps: {
      children: labels.tx.viewTransaction,
      variant: "tertiary",
      onPress: () => window.open(explorerTxUrl(signature), "_blank", "noopener,noreferrer"),
    },
  });
}

/**
 * Sends one transaction from the connected wallet and refreshes the chain reads afterwards, win or
 * lose. Never throws: the result says what happened, for the caller to show.
 */
export function useTransaction() {
  const { signer } = useWallet();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);

  const send = useCallback(
    async (build: (user: TransactionSigner) => Promise<Instruction[]>): Promise<TxResult> => {
      if (!signer) return { ok: false, kind: "unknown" };
      setPending(true);
      try {
        const signature = await signAndConfirm(signer, build);
        return { ok: true, signature };
      } catch (error) {
        const kind = classifyFailure(error);
        if (kind === "unknown") console.warn("transaction failed", error);
        return { ok: false, kind };
      } finally {
        setPending(false);
        refreshAfterTransaction(client);
      }
    },
    [signer, client],
  );

  return { send, pending, ready: signer !== null };
}
