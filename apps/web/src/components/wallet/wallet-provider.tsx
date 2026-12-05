"use client";

import {
  SelectedWalletAccountContextProvider,
  useSelectedWalletAccount,
  useSignAndSendTransaction,
  useSignTransaction,
} from "@solana/react";
import { getWalletFeature, type UiWallet, type UiWalletAccount } from "@wallet-standard/react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CHAIN } from "@/lib/chain";
import type { WalletSigner } from "@/lib/send";
import { ConnectDialog } from "./connect-dialog";

const STORAGE_KEY = "holyfake:wallet";
const SIGN = "solana:signTransaction";
const SIGN_AND_SEND = "solana:signAndSendTransaction";

/**
 * A wallet we can trade with: it connects, it lists devnet, and it can sign a transaction (and
 * maybe send it). Everything else is hidden from the list.
 */
function canTrade(wallet: UiWallet): boolean {
  return (
    wallet.features.includes("standard:connect") &&
    wallet.chains.includes(CHAIN) &&
    (wallet.features.includes(SIGN) || wallet.features.includes(SIGN_AND_SEND))
  );
}

const storage = {
  getSelectedWallet: () =>
    typeof window === "undefined" ? null : window.localStorage.getItem(STORAGE_KEY),
  storeSelectedWallet: (key: string) => window.localStorage.setItem(STORAGE_KEY, key),
  deleteSelectedWallet: () => window.localStorage.removeItem(STORAGE_KEY),
};

type ConnectFeature = { connect: (input?: { silent?: boolean }) => Promise<unknown> };

/**
 * After a reload a wallet lists no accounts until the page connects again. Asks the wallet chosen
 * last time to reconnect without a prompt, so the choice survives the reload.
 */
function useReconnect(wallets: readonly UiWallet[], connected: boolean) {
  const [tried, setTried] = useState<string | null>(null);
  useEffect(() => {
    if (connected) return;
    const saved = storage.getSelectedWallet()?.split(":")[0];
    const wallet = saved ? wallets.find((w) => w.name === saved) : undefined;
    if (!wallet || tried === wallet.name) return;
    setTried(wallet.name);
    const feature = getWalletFeature(wallet, "standard:connect") as ConnectFeature;
    feature.connect({ silent: true }).catch(() => {});
  }, [wallets, connected, tried]);
}

/**
 * The newest value behind a ref that never changes. The wallet hooks return a new function on
 * every render for wallets that build their feature objects on each read; an effect that depended
 * on that function set the signer after every render, and that endless loop of updates kept
 * route changes from ever finishing.
 */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Picks the signing path. Prefer signTransaction: the app then sends through its own devnet RPC,
 * so the transaction lands on devnet whatever network the wallet itself is set to. A wallet that
 * only signs and sends gets that path instead. One hook each, so each lives in its own component.
 */
function SignBridge({
  account,
  onSigner,
}: {
  account: UiWalletAccount;
  onSigner: (s: WalletSigner) => void;
}) {
  const sign = useLatest(useSignTransaction(account, CHAIN));
  useEffect(() => {
    onSigner({
      address: account.address,
      mode: "sign",
      sign: async (transaction) => (await sign.current({ transaction })).signedTransaction,
    });
  }, [account.address, sign, onSigner]);
  return null;
}

function SignAndSendBridge({
  account,
  onSigner,
}: {
  account: UiWalletAccount;
  onSigner: (s: WalletSigner) => void;
}) {
  const signAndSend = useLatest(useSignAndSendTransaction(account, CHAIN));
  useEffect(() => {
    onSigner({
      address: account.address,
      mode: "signAndSend",
      signAndSend: async (transaction) => (await signAndSend.current({ transaction })).signature,
    });
  }, [account.address, signAndSend, onSigner]);
  return null;
}

interface WalletContextValue {
  account: UiWalletAccount | undefined;
  /** Null until a wallet is connected and its signing path is known. */
  signer: WalletSigner | null;
  wallets: readonly UiWallet[];
  select: (account: UiWalletAccount | undefined) => void;
  openConnect: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function useWallet(): WalletContextValue {
  const value = useContext(WalletContext);
  if (!value) throw new Error("useWallet outside WalletProvider");
  return value;
}

function WalletState({ children }: { children: ReactNode }) {
  const [account, setAccount, wallets] = useSelectedWalletAccount();
  // Forgetting the account also forgets the saved choice: the library skips that when the wallet
  // already dropped the account itself, and the next reload would then reconnect it.
  const select = useCallback(
    (next: UiWalletAccount | undefined) => {
      if (!next) storage.deleteSelectedWallet();
      setAccount(next);
    },
    [setAccount],
  );
  const [signer, setSigner] = useState<WalletSigner | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  useReconnect(wallets, account !== undefined);

  const usable = account?.chains.includes(CHAIN) ? account : undefined;
  const mode = usable?.features.includes(SIGN)
    ? "sign"
    : usable?.features.includes(SIGN_AND_SEND)
      ? "signAndSend"
      : null;
  const current = signer && usable && signer.address === usable.address ? signer : null;

  const openConnect = useCallback(() => setConnectOpen(true), []);
  const value = useMemo(
    () => ({ account: usable, signer: current, wallets, select, openConnect }),
    [usable, current, wallets, select, openConnect],
  );

  return (
    <WalletContext.Provider value={value}>
      {usable && mode === "sign" ? (
        <SignBridge key={usable.address} account={usable} onSigner={setSigner} />
      ) : null}
      {usable && mode === "signAndSend" ? (
        <SignAndSendBridge key={usable.address} account={usable} onSigner={setSigner} />
      ) : null}
      {children}
      <ConnectDialog isOpen={connectOpen} onOpenChange={setConnectOpen} />
    </WalletContext.Provider>
  );
}

export function WalletProvider({ children }: { children: ReactNode }) {
  return (
    <SelectedWalletAccountContextProvider filterWallets={canTrade} stateSync={storage}>
      <WalletState>{children}</WalletState>
    </SelectedWalletAccountContextProvider>
  );
}
