import type { UiWallet } from "@wallet-standard/react";
import { describe, expect, it } from "vitest";
import { disconnectWallet } from "./disconnect";

// A UiWallet is branded by the wallet registry; only `features` matters here.
const wallet = (features: UiWallet["features"]) => ({ features }) as unknown as UiWallet;

describe("disconnectWallet", () => {
  it("settles for a wallet without standard:disconnect, which the Wallet Standard allows", async () => {
    await expect(
      disconnectWallet(wallet(["standard:connect", "solana:signTransaction"])),
    ).resolves.toBeUndefined();
  });
});
