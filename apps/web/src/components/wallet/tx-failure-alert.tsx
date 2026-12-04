"use client";

import { Alert } from "@heroui/react";
import type { FailureKind } from "@/lib/tx-errors";
import { GetFundsButton } from "./test-funds";
import { failureText, fundsHelp } from "./use-transaction";

/** What went wrong with a transaction and what to do next, next to the action that failed. */
export function TxFailureAlert({ kind, spendsUsdc }: { kind: FailureKind; spendsUsdc: boolean }) {
  const text = failureText(kind, spendsUsdc);
  return (
    <Alert status={kind === "rejected" ? "default" : "danger"}>
      <Alert.Indicator />
      <Alert.Content className="gap-2">
        <Alert.Title>{text.title}</Alert.Title>
        <Alert.Description>{text.body}</Alert.Description>
        {fundsHelp(kind, spendsUsdc) ? (
          <div>
            <GetFundsButton />
          </div>
        ) : null}
      </Alert.Content>
    </Alert>
  );
}
