"use client";

import { Toast } from "@heroui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { type ReactNode, useEffect, useState } from "react";
import { MotionProvider } from "@/components/motion";
import { WalletProvider } from "@/components/wallet/wallet-provider";
import { isRateLimited } from "@/lib/rpc-backoff";

/** Only a build with NEXT_PUBLIC_DEV_WALLET=1 contains the test wallet; others drop this code. */
function useDevWallet() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEV_WALLET === "1") {
      void import("@/components/wallet/dev-wallet").then((m) => m.registerDevWallet());
    }
  }, []);
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            // A rate-limited chain read gets more patience; the RPC transport already backs off.
            retry: (failures, error) => failures < (isRateLimited(error) ? 3 : 1),
          },
        },
      }),
  );
  useDevWallet();
  return (
    <ThemeProvider
      attribute={["class", "data-theme"]}
      defaultTheme="dark"
      disableTransitionOnChange
    >
      <QueryClientProvider client={queryClient}>
        <MotionProvider>
          <WalletProvider>{children}</WalletProvider>
        </MotionProvider>
        <Toast.Provider placement="bottom end" />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
