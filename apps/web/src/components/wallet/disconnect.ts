import { getWalletFeature, type UiWallet } from "@wallet-standard/react";

const DISCONNECT = "standard:disconnect";

type DisconnectFeature = { disconnect: () => Promise<void> };

/**
 * Asks the wallet to drop this site's accounts. `standard:disconnect` is optional in the Wallet
 * Standard, and looking up a feature a wallet lacks throws, so a wallet without it is left as is.
 */
export async function disconnectWallet(wallet: UiWallet): Promise<void> {
  if (!wallet.features.includes(DISCONNECT)) return;
  await (getWalletFeature(wallet, DISCONNECT) as DisconnectFeature).disconnect();
}
