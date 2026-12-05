"use client";

import {
  Avatar,
  Button,
  buttonVariants,
  Chip,
  Popover,
  Separator,
  Skeleton,
  toast,
} from "@heroui/react";
import type { UiWallet } from "@wallet-standard/react";
import { ChevronDown, Copy, Droplets, LayoutList, LogOut, Wallet } from "lucide-react";
import NextLink from "next/link";
import { useState } from "react";
import { labels } from "@/data/labels";
import { formatMicro } from "@/lib/amounts";
import { useWalletRead } from "@/lib/chain-queries";
import { shortAddress } from "@/lib/format";
import { disconnectWallet } from "./disconnect";
import { useTestFunds } from "./test-funds";
import { useWallet } from "./wallet-provider";
import { appHref } from "@/lib/routes";

function WalletAvatar({ wallet, size }: { wallet: UiWallet; size: "sm" | "md" }) {
  return (
    <Avatar size={size}>
      <Avatar.Image alt="" src={wallet.icon} />
      <Avatar.Fallback>{wallet.name.slice(0, 1)}</Avatar.Fallback>
    </Avatar>
  );
}

/** One balance: the number large, its unit under it. A Skeleton of the same size while it loads. */
function Balance({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-surface-secondary p-3">
      {value === null ? (
        <Skeleton className="h-8 w-20 rounded-md" />
      ) : (
        <span className="h-8 truncate text-2xl font-semibold tabular-nums">{value}</span>
      )}
      <span className="text-sm text-muted">{label}</span>
    </div>
  );
}

function ConnectedProfile({ address, wallet }: { address: string; wallet: UiWallet }) {
  const { select } = useWallet();
  const funds = useTestFunds();
  const balances = useWalletRead();
  const [isOpen, setOpen] = useState(false);
  const short = shortAddress(address);

  const open = (next: boolean) => {
    setOpen(next);
    // What the popover shows is read when it opens, so it is never older than this click.
    if (next) void balances.refetch();
  };
  const copy = () => {
    // Some browsers refuse clipboard access; then nothing happens and no toast claims a copy.
    void navigator.clipboard
      .writeText(address)
      .then(() => toast(labels.wallet.copied))
      .catch(() => {});
  };
  const leave = () => {
    setOpen(false);
    // Forget the account even if the wallet refuses to disconnect.
    void disconnectWallet(wallet)
      .catch(() => {})
      .finally(() => select(undefined));
  };

  const data = balances.data;
  const failed = !data && balances.isError;

  return (
    <Popover isOpen={isOpen} onOpenChange={open}>
      <Button
        aria-label={labels.wallet.menu(short)}
        className="min-h-11 gap-2 ps-2"
        size="lg"
        variant="secondary"
      >
        <WalletAvatar size="sm" wallet={wallet} />
        <span className="tabular-nums">{short}</span>
        <ChevronDown
          aria-hidden
          className={`size-4 transition-transform duration-150 motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
        />
      </Button>
      <Popover.Content className="w-80 max-w-[calc(100vw-2rem)]" placement="bottom end">
        <Popover.Dialog className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <WalletAvatar size="md" wallet={wallet} />
            <div className="flex min-w-0 flex-1 flex-col">
              <Popover.Heading className="text-base font-medium">
                {labels.wallet.profileTitle}
              </Popover.Heading>
              <span className="text-sm text-muted tabular-nums">{short}</span>
            </div>
            <Button
              isIconOnly
              aria-label={labels.wallet.copy}
              className="size-11"
              size="lg"
              variant="tertiary"
              onPress={copy}
            >
              <Copy aria-hidden className="size-4" />
            </Button>
          </div>

          <div aria-busy={data ? undefined : true} className="grid grid-cols-2 gap-2">
            {data ? null : (
              <span className="sr-only" role="status">
                {failed ? labels.wallet.balancesUnavailable : labels.wallet.loadingBalances}
              </span>
            )}
            <Balance
              label={labels.wallet.solBalance}
              value={data ? formatMicro(data.lamports / 1_000n, 3) : failed ? "—" : null}
            />
            <Balance
              label={labels.wallet.usdcBalance}
              value={data ? `$${formatMicro(data.usdc, 2)}` : failed ? "—" : null}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Button
              fullWidth
              className="min-h-11"
              isPending={funds.pending}
              size="lg"
              variant="secondary"
              onPress={() => void funds.request()}
            >
              <Droplets aria-hidden className="size-4" />
              {labels.funds.get}
            </Button>
            <NextLink
              className={`${buttonVariants({ variant: "tertiary", size: "lg", fullWidth: true })} min-h-11`}
              href={appHref("/positions")}
              onClick={() => setOpen(false)}
            >
              <LayoutList aria-hidden className="size-4" />
              {labels.shell.positions}
            </NextLink>
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-2">
            <Chip size="sm" variant="secondary">
              <Chip.Label>{labels.wallet.devnet}</Chip.Label>
            </Chip>
            <Button className="min-h-11" size="lg" variant="danger-soft" onPress={leave}>
              <LogOut aria-hidden className="size-4" />
              {labels.wallet.disconnect}
            </Button>
          </div>
          <p className="text-sm text-muted">{labels.wallet.devnetNote}</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

/** "Connect wallet", or the connected wallet as a profile button that opens its balances. */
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
  return <ConnectedProfile address={account.address} wallet={wallet} />;
}
