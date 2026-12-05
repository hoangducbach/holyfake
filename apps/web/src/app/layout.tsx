import type { Metadata, Viewport } from "next";
import { Fredoka } from "next/font/google";
import type { ReactNode } from "react";
import { labels } from "@/data/labels";
import { Providers } from "./providers";
import "./globals.css";

const fredoka = Fredoka({ subsets: ["latin"], variable: "--font-fredoka" });

export const metadata: Metadata = {
  title: labels.appName,
  description: labels.tagline,
  // Transparent icons: the logo drawn for dark browser chrome, and the one for light.
  icons: {
    icon: [
      { url: "/brand/favicon-dark.png", type: "image/png", media: "(prefers-color-scheme: dark)" },
      {
        url: "/brand/favicon-light.png",
        type: "image/png",
        media: "(prefers-color-scheme: light)",
      },
    ],
    shortcut: "/favicon.ico",
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

/** Every page: fonts, theme and wallet. The landing page, the app and the docs add their own frame. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={fredoka.variable}>
      <body className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased">
        <Providers>
          <a
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
            href="#main"
          >
            {labels.shell.skipToContent}
          </a>
          {children}
        </Providers>
      </body>
    </html>
  );
}
