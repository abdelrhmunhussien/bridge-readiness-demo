import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

// First paint picks the mode before React loads (no flash): saved choice, then
// ?mode=light|dark, then the system setting. ThemeToggle changes it afterwards.
const themeBootstrap = `(function(){var m=null;try{var q=new URLSearchParams(location.search).get("mode");if(q==="light"||q==="dark"){m=q;localStorage.setItem("bridge-theme",q);}else{var s=localStorage.getItem("bridge-theme");if(s==="light"||s==="dark")m=s;}}catch(e){}if(!m)m=window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.mode=m;var l="en";try{var ql=new URLSearchParams(location.search).get("lang");if(ql==="ar"||ql==="en"){l=ql;localStorage.setItem("bridge-lang",ql);}else if(localStorage.getItem("bridge-lang")==="ar")l="ar";}catch(e){}document.documentElement.lang=l;document.documentElement.dir=l==="ar"?"rtl":"ltr";})();`;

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

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0F1430" },
    { media: "(prefers-color-scheme: light)", color: "#F5F3EE" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-mode="dark"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
