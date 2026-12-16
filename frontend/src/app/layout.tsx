import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { Sofia_Sans, Sofia_Sans_Condensed } from "next/font/google";
import type { ReactNode } from "react";

import { Providers } from "@/components/providers";
import { AppShell } from "@/components/shell/app-shell";
import { appConfig } from "@/config/app";

import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

/** Sofia Sans е създаден за София и има българските форми на буквите. */
const sans = Sofia_Sans({ subsets: ["cyrillic", "latin"], variable: "--font-sofia" });
const condensed = Sofia_Sans_Condensed({
  subsets: ["cyrillic", "latin"],
  variable: "--font-sofia-condensed",
});

export const metadata: Metadata = {
  metadataBase: new URL(appConfig.siteUrl),
  title: { default: appConfig.name, template: `%s · ${appConfig.name}` },
  description: appConfig.description,
  openGraph: { siteName: appConfig.name, locale: "bg_BG", type: "website" },
};

export const viewport: Viewport = {
  themeColor: appConfig.themeColor,
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bg" suppressHydrationWarning className={`${sans.variable} ${condensed.variable}`}>
      <body className="antialiased">
        <NextIntlClientProvider>
          <Providers>
            <AppShell>{children}</AppShell>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
