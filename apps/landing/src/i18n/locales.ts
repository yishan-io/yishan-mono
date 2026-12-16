export const locales = ["en", "zh"] as const;

export type Locale = (typeof locales)[number];

/** Site paths that exist in every locale. */
export type SitePath = "/" | "/about" | "/privacy";

export const htmlLang: Record<Locale, string> = {
  en: "en",
  zh: "zh-CN",
};

/** Builds the URL of a site path in a locale: English at the root, Chinese under /zh. */
export function localePath(locale: Locale, path: SitePath): string {
  if (locale === "en") {
    return path;
  }
  return path === "/" ? "/zh" : `/zh${path}`;
}
