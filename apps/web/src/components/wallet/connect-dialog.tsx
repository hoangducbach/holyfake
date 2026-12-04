"use client";

import { Alert, Avatar, Button } from "@heroui/react";
import { type UiWallet, useConnect } from "@wallet-standard/react";
import { useState } from "react";
import { labels } from "@/data/labels";
import { CHAIN } from "@/lib/chain";
import { ResponsiveDialog } from "../responsive-dialog";
import { useWallet } from "./wallet-provider";

function WalletOption({
  wallet,
  onConnected,
  onFailed,
}: {
  wallet: UiWallet;
  onConnected: () => void;
  onFailed: () => void;
}) {
  const { select } = useWallet();
  const [connecting, connect] = useConnect(wallet);
  const choose = async () => {
    try {
      const accounts = await connect();
      const account = accounts.find((a) => a.chains.includes(CHAIN)) ?? accounts[0];
      if (!account) throw new Error("no account");
      select(account);
      onConnected();
    } catch {
      onFailed();
    }
  };
  return (
    <Button
      className="justify-start"
      fullWidth
      isPending={connecting}
      size="lg"
      variant="secondary"
      onPress={choose}
    >
      <Avatar size="sm">
        <Avatar.Image alt="" src={wallet.icon} />
        <Avatar.Fallback>{wallet.name.slice(0, 1)}</Avatar.Fallback>
      </Avatar>
      {wallet.name}
    </Button>
  );
}

/** Lists the wallets this browser has that can trade on devnet. */
export function ConnectDialog({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { wallets } = useWallet();
  const [failed, setFailed] = useState(false);
  const change = (open: boolean) => {
    setFailed(false);
    onOpenChange(open);
  };
  return (
    <ResponsiveDialog
      footer={
        <Button size="lg" slot="close" variant="tertiary">
          {labels.common.close}
        </Button>
      }
      heading={labels.wallet.dialogTitle}
      isOpen={isOpen}
      onOpenChange={change}
    >
      <p className="text-sm text-muted">{labels.wallet.network}</p>
      {wallets.length === 0 ? (
        <p>{labels.wallet.noWallet}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {wallets.map((wallet) => (
            <li key={wallet.name}>
              <WalletOption
                wallet={wallet}
                onConnected={() => change(false)}
                onFailed={() => setFailed(true)}
              />
            </li>
          ))}
        </ul>
      )}
      {failed ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{labels.wallet.connectFailed}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
    </ResponsiveDialog>
  );
}
