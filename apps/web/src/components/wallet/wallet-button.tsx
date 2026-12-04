"use client";

import { Button, Description, Dropdown, Header, Label, toast } from "@heroui/react";
import { type UiWallet, useDisconnect } from "@wallet-standard/react";
import { ChevronDown, Wallet } from "lucide-react";
import type { Key } from "react";
import { labels } from "@/data/labels";
import { formatSol, formatUsdcExact } from "@/lib/amounts";
import { useWalletRead } from "@/lib/chain-queries";
import { shortAddress } from "@/lib/format";
import { useTestFunds } from "./test-funds";
import { useWallet } from "./wallet-provider";

function ConnectedMenu({ address, wallet }: { address: string; wallet: UiWallet }) {
  const { select } = useWallet();
  const funds = useTestFunds();
  const balances = useWalletRead();
  const [, disconnect] = useDisconnect(wallet);

  const onAction = (key: Key) => {
    if (key === "copy") {
      // Some browsers refuse clipboard access; the address is still in the button label.
      void navigator.clipboard
        .writeText(address)
        .then(() => toast(labels.wallet.copied))
        .catch(() => {});
    } else if (key === "funds") {
      void funds.request();
    } else if (key === "disconnect") {
      // Forget the account even if the wallet refuses to disconnect.
      void disconnect()
        .catch(() => {})
        .finally(() => select(undefined));
    }
  };

  return (
    <Dropdown>
      <Button
        aria-label={labels.wallet.menu(shortAddress(address))}
        isPending={funds.pending}
        size="lg"
        variant="secondary"
      >
        <Wallet aria-hidden className="size-4" />
        <span className="tabular-nums">{shortAddress(address)}</span>
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu onAction={onAction}>
          <Dropdown.Section>
            <Header>{labels.wallet.devnet}</Header>
            <Dropdown.Item id="funds" textValue={labels.funds.get}>
              <div className="flex flex-col">
                <Label>{labels.funds.get}</Label>
                {balances.data ? (
                  <Description className="tabular-nums">
                    {labels.wallet.balances(
                      formatUsdcExact(balances.data.usdc),
                      formatSol(balances.data.lamports),
                    )}
                  </Description>
                ) : null}
              </div>
            </Dropdown.Item>
            <Dropdown.Item id="copy" textValue={labels.wallet.copy}>
              <Label>{labels.wallet.copy}</Label>
            </Dropdown.Item>
            <Dropdown.Item id="disconnect" textValue={labels.wallet.disconnect} variant="danger">
              <Label>{labels.wallet.disconnect}</Label>
            </Dropdown.Item>
          </Dropdown.Section>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/** "Connect wallet", or the connected address with a menu to copy it, get funds and disconnect. */
export function WalletButton() {
  const { account, wallets, openConnect } = useWallet();
  const wallet = account
    ? wallets.find((w) => w.accounts.some((a) => a.address === account.address))
    : undefined;
  if (!account || !wallet) {
    return (
      <Button size="lg" variant="primary" onPress={openConnect}>
        <Wallet aria-hidden className="size-4" />
        {labels.wallet.connect}
      </Button>
    );
  }
  return <ConnectedMenu address={account.address} wallet={wallet} />;
}
