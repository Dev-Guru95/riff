import type { Metadata, Viewport } from "next";
import { Exo_2, Inter } from "next/font/google";
import "./globals.css";
import { ReferralCapture } from "@/components/ReferralCapture";

// The two brand faces (RIFF Brand Guidelines, p.7 "The Typeface"). Both are
// pulled through next/font, which self-hosts them from this origin — the same
// files that ship in New-brand/03 Typography, with no extra dependency, no
// request to Google at runtime and no layout shift.

// Inter — "secondary body copy and dense interface".
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
// Exo 2 — "primary display and structure headers". Used for every heading and
// for the wordmark fallback; see globals.css.
const exo2 = Exo_2({ variable: "--font-exo2", subsets: ["latin"], display: "swap" });

// metadataBase makes every relative URL Next generates — canonical links, Open
// Graph and Twitter image URLs — absolute against the right host. Driven by
// APP_URL so it follows the domain rather than hardcoding one, which is the
// mistake that leaves social previews pointing at an old domain for years.
const siteUrl = process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "RIFF — Grow the Business Behind Your Music",
  description:
    "AI-powered training and tools for independent artists: branding, fan growth, marketing and revenue — your entire business, accelerated.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "RIFF",
    url: "/",
    title: "RIFF — Grow the Business Behind Your Music",
    description:
      "AI-powered training and tools for independent artists: branding, fan growth, marketing and revenue — your entire business, accelerated.",
  },
};

// Pinch-zoom is deliberately left enabled (no maximum-scale): disabling it is an
// accessibility regression for anyone who needs to magnify a lesson. themeColor
// matches --background so the Android status bar blends into the app shell
// instead of showing a white strip above it.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Ink Black (#050505), so the Android status bar blends into the app shell.
  themeColor: "#050505",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${exo2.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {/* Captures ?ref= on the landing page so attribution survives the
            browsing a learner does before reaching the signup form. */}
        <ReferralCapture />
        {children}
      </body>
    </html>
  );
}
