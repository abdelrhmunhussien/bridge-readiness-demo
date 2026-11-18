import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

// Dev-only (or explicit flag) helper; keep it out of production bundles.
const PaletteSwitcher =
  process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_PALETTE_SWITCHER === "true"
    ? dynamic(() => import("./components/bridge/PaletteSwitcher"))
    : (() => null);

const themeBootstrap = `(function(){var key="bridge-palette-choice";var palettes=["nile","trust-blue","plum-apricot","evergreen-mint"];var choice={palette:"nile",mode:"dark"};try{var saved=JSON.parse(localStorage.getItem(key)||"null");if(saved&&palettes.indexOf(saved.palette)!==-1&&(saved.mode==="dark"||saved.mode==="light"))choice=saved;}catch(e){}try{var params=new URLSearchParams(location.search);var palette=params.get("palette");var mode=params.get("mode");if(palettes.indexOf(palette)!==-1)choice.palette=palette;if(mode==="dark"||mode==="light")choice.mode=mode;if(palettes.indexOf(palette)!==-1||mode==="dark"||mode==="light")localStorage.setItem(key,JSON.stringify(choice));}catch(e){}document.documentElement.dataset.palette=choice.palette;document.documentElement.dataset.mode=choice.mode;})();`;

// Geist is self-hosted from the `geist` package (next/font/local under the hood),
// so builds never need to reach Google Fonts.

export const metadata: Metadata = {
  title: "BRIDGE — Evidence-backed readiness for tech roles",
  description:
    "Find credible tech internships and entry-level roles in Egypt, and see the evidence behind your readiness.",
  openGraph: {
    title: "BRIDGE — Evidence-backed readiness for tech roles",
    description:
      "Find credible tech internships and entry-level roles in Egypt, and see the evidence behind your readiness.",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "BRIDGE — Evidence-backed readiness for tech roles",
    description:
      "Find credible tech internships and entry-level roles in Egypt, and see the evidence behind your readiness.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-palette="nile"
      data-mode="dark"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <PaletteSwitcher />
      </body>
    </html>
  );
}
