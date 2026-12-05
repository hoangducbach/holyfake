/**
 * A Wallet Standard wallet for testing the app without a browser extension. It is bundled only
 * when NEXT_PUBLIC_DEV_WALLET=1 at build time (see providers.tsx). Its keypair is generated in the
 * browser and kept in localStorage: a throwaway devnet key, never a real one.
 *
 * It offers both signing paths, like Phantom does. Set localStorage "holyfake:test-wallet-mode" to
 * "sign-and-send" to offer only solana:signAndSendTransaction and exercise that path.
 */
import {
  createKeyPairSignerFromPrivateKeyBytes,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  type KeyPairSigner,
} from "@solana/kit";
import { CHAIN, rpc } from "@/lib/chain";

const KEY = "holyfake:test-wallet-key";
const CONNECTED = "holyfake:test-wallet-connected";
const MODE = "holyfake:test-wallet-mode";
const NAME = "Test wallet";
const ICON =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iOCIgZmlsbD0iIzRhNGE0YSIvPjx0ZXh0IHg9IjE2IiB5PSIyMiIgZm9udC1zaXplPSIxNiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZmlsbD0iI2ZmZiI+VDwvdGV4dD48L3N2Zz4=" as const;

type Listener = (properties: { accounts?: readonly unknown[] }) => void;

function seedBytes(): Uint8Array {
  const saved = window.localStorage.getItem(KEY);
  if (saved) return Uint8Array.from(atob(saved), (c) => c.charCodeAt(0));
  const seed = crypto.getRandomValues(new Uint8Array(32));
  window.localStorage.setItem(KEY, btoa(String.fromCharCode(...seed)));
  return seed;
}

async function signWire(signer: KeyPairSigner, wire: Uint8Array) {
  const transaction = getTransactionDecoder().decode(wire);
  // The wallet signs whatever the page compiled; the decoded bytes carry no size or lifetime brand.
  const [signatures] = await signer.signTransactions([
    transaction as Parameters<KeyPairSigner["signTransactions"]>[0][number],
  ]);
  const signed = { ...transaction, signatures: { ...transaction.signatures, ...signatures } };
  return { signed, signature: signatures?.[signer.address] as Uint8Array };
}

let registered: Promise<void> | undefined;

/** Registers the test wallet once per page, however often it is called (Strict Mode runs effects twice). */
export function registerDevWallet(): Promise<void> {
  registered ??= register();
  return registered;
}

async function register(): Promise<void> {
  const signer = await createKeyPairSignerFromPrivateKeyBytes(seedBytes());
  const onlySignAndSend = window.localStorage.getItem(MODE) === "sign-and-send";
  const listeners = new Set<Listener>();

  const accountFeatures = onlySignAndSend
    ? (["solana:signAndSendTransaction"] as const)
    : (["solana:signTransaction", "solana:signAndSendTransaction"] as const);
  const account = Object.freeze({
    address: signer.address,
    publicKey: new Uint8Array(getAddressEncoder().encode(signer.address)),
    chains: [CHAIN],
    features: accountFeatures,
    label: NAME,
  });

  let connected = window.localStorage.getItem(CONNECTED) === "1";
  const emit = () => {
    for (const l of listeners) l({ accounts: wallet.accounts });
  };

  const signTransaction = async (...inputs: { transaction: Uint8Array }[]) =>
    Promise.all(
      inputs.map(async ({ transaction }) => {
        const { signed } = await signWire(signer, transaction);
        return { signedTransaction: new Uint8Array(getTransactionEncoder().encode(signed)) };
      }),
    );

  const signAndSendTransaction = async (...inputs: { transaction: Uint8Array }[]) =>
    Promise.all(
      inputs.map(async ({ transaction }) => {
        const { signed, signature } = await signWire(signer, transaction);
        await rpc
          .sendTransaction(getBase64EncodedWireTransaction(signed), {
            encoding: "base64",
            preflightCommitment: "confirmed",
          })
          .send();
        return { signature };
      }),
    );

  const features: Record<string, unknown> = {
    "standard:connect": {
      version: "1.0.0",
      connect: async () => {
        connected = true;
        window.localStorage.setItem(CONNECTED, "1");
        emit();
        return { accounts: wallet.accounts };
      },
    },
    "standard:disconnect": {
      version: "1.0.0",
      disconnect: async () => {
        connected = false;
        window.localStorage.removeItem(CONNECTED);
        emit();
      },
    },
    "standard:events": {
      version: "1.0.0",
      on: (_event: "change", listener: Listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    "solana:signAndSendTransaction": {
      version: "1.0.0",
      supportedTransactionVersions: ["legacy", 0],
      signAndSendTransaction,
    },
  };
  if (!onlySignAndSend) {
    features["solana:signTransaction"] = {
      version: "1.0.0",
      supportedTransactionVersions: ["legacy", 0],
      signTransaction,
    };
  }

  const wallet = {
    version: "1.0.0" as const,
    name: NAME,
    icon: ICON,
    chains: [CHAIN],
    features,
    get accounts() {
      return connected ? [account] : [];
    },
  };

  // The Wallet Standard registration handshake, as @wallet-standard/wallet's registerWallet does it.
  const callback = ({ register }: { register: (w: typeof wallet) => unknown }) => register(wallet);
  window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: callback }));
  window.addEventListener("wallet-standard:app-ready", (event) =>
    callback((event as CustomEvent).detail),
  );
}
