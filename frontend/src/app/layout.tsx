import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

// Geist is self-hosted from the `geist` package (next/font/local under the hood),
// so builds never need to reach Google Fonts.

export const metadata: Metadata = {
  title: "BRIDGE — Evidence-backed readiness for tech roles",
  description:
    "Find credible tech internships and entry-level roles in Egypt, and see the evidence behind your readiness.",
};

export const viewport: Viewport = {
  themeColor: "#0A0E1A",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
