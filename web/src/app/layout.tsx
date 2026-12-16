import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { SessionProvider } from "@/components/SessionProvider";
import { SiteFooter } from "@/components/SiteFooter";
import { TopNav } from "@/components/TopNav";
import "./globals.css";

// Self-hosted (latin, variable) so builds never fetch from Google Fonts.
const plusJakarta = localFont({
  src: "./fonts/plus-jakarta-sans.woff2",
  weight: "400 700",
  variable: "--font-sans",
  display: "swap",
});

// Libre Baskerville: the open-source cut closest to the logo's Baskerville wordmark.
const baskerville = localFont({
  src: [
    { path: "./fonts/libre-baskerville.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/libre-baskerville-italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-display",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono.woff2",
  weight: "400 500",
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ZeroLeak by Thirdbots",
    template: "%s · ZeroLeak by Thirdbots",
  },
  description:
    "Instant verified rate-card answers and 24/7 appointment booking for local clinics, salons, spas, and consultants.",
  manifest: "/manifest.json",
  other: {
    "facebook-domain-verification": "35q3nvdq7x2opumc181uho5vpeb305",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${baskerville.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#F6F3EE] font-sans text-[#1F1C18] selection:bg-[#1B4332] selection:text-white">
        <SessionProvider>
          <div className="flex min-h-screen flex-col">
            <a href="#page-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-3 focus:text-sm focus:font-semibold">
              Skip to content
            </a>
            <TopNav />
            <div id="page-content" tabIndex={-1} className="min-w-0 flex-1 scroll-mt-36 md:scroll-mt-16">{children}</div>
            <SiteFooter />
          </div>
        </SessionProvider>
      </body>
    </html>
  );
}
