import { EB_Garamond } from "next/font/google";
import Script from "next/script";
import { getDictionary, htmlLang, type Locale } from "@/i18n";
// Fangsong for Chinese headings and the manifesto. Split by character, so a page loads only the slices it uses.
import "@chinese-fonts/zqfs/dist/ZhuqueFangsong-Regular/result.css";
import "../app/globals.css";
import { THEME_SCRIPT } from "./theme-toggle";

/** Serif for Latin headings and the manifesto. next/font downloads it at build time and serves it from this site. */
const garamond = EB_Garamond({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  variable: "--font-garamond",
  display: "swap",
});

/** The <html> shell shared by the English and Chinese root layouts. */
export function RootDocument({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  const text = getDictionary(locale);

  return (
    // The head script sets data-theme before React loads, so the attribute differs from the server HTML.
    <html lang={htmlLang[locale]} data-theme="dark" className={garamond.variable} suppressHydrationWarning>
      {/* biome-ignore lint/style/noHeadElement: an App Router root layout renders its own <head> */}
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script, no user input. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-canvas font-sans text-fg">
        <a
          href="#main"
          className="fixed top-3 left-3 z-50 -translate-y-20 rounded-lg bg-leaf px-4 py-2 text-sm font-medium text-canvas focus:translate-y-0"
        >
          {text.nav.skip}
        </a>
        {children}
        {gaId ? (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
            <Script id="google-analytics" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${gaId}');`}
            </Script>
          </>
        ) : null}
      </body>
    </html>
  );
}
