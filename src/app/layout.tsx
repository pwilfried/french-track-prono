import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

import { TrackBackground } from "@/components/home/track-background";
import { SiteFooter } from "@/components/legal/site-footer";
import { BottomNav } from "@/components/shell/bottom-nav";
import { HydrationMarker } from "@/components/shell/hydration-marker";
import { NewVersionNotice } from "@/components/shell/new-version-notice";
import { ServiceWorker } from "@/components/shell/service-worker";
import { PlayerOnly } from "@/components/shell/player-only";
import { SiteHeader } from "@/components/shell/site-header";

import { DemoBanner } from "./demo-banner";
import { robotsMeta } from "./indexing";
import { appViewport } from "./viewport";
import { messages } from "./messages.fr";
import "./globals.css";

// Self-hosted fonts (npm packages @fontsource-variable/* and @fontsource/*): no request to Google at runtime.
const display = localFont({
  src: "../../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
});

const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  weight: "100 900",
});

const mono = localFont({
  src: "../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-jetbrains",
  weight: "100 800",
});

// The game direction (#1456): Barlow Condensed for titles and numbers, static weights only. Not
// preloaded while no page uses it yet: the redesigned screens turn the preload on.
const game = localFont({
  preload: false,
  src: [
    {
      path: "../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2",
      weight: "700",
    },
    {
      path: "../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2",
      weight: "800",
    },
    {
      path: "../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-900-normal.woff2",
      weight: "900",
    },
  ],
  variable: "--font-barlow",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: messages.app.name,
  description: messages.app.description,
  robots: robotsMeta(),
  // The browser tab shows the hare's head; the home screen shows a close-up
  // of the hare; a shared link shows the hare above « French Track ».
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: messages.app.short, statusBarStyle: "default" },
  openGraph: {
    title: messages.app.name,
    description: messages.app.description,
    locale: "fr_FR",
    type: "website",
    siteName: messages.app.name,
    images: [{ url: "/icons/link-preview.png", width: 512, height: 512 }],
  },
  twitter: {
    card: "summary",
    title: messages.app.name,
    description: messages.app.description,
    images: ["/icons/link-preview.png"],
  },
};

export const viewport: Viewport = appViewport;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="fr"
      className={`${display.variable} ${inter.variable} ${mono.variable} ${game.variable} h-full antialiased`}
    >
      <body className="relative isolate min-h-full flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <TrackBackground />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:font-semibold focus:text-card-foreground focus:ring-2 focus:ring-ring"
        >
          {messages.app.skipToContent}
        </a>
        <DemoBanner />
        <PlayerOnly>
          <SiteHeader />
        </PlayerOnly>
        {children}
        <PlayerOnly>
          <SiteFooter />
          <BottomNav />
        </PlayerOnly>
        <NewVersionNotice />
        <ServiceWorker />
        <HydrationMarker />
      </body>
    </html>
  );
}
