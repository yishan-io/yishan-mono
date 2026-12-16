import { type Dictionary, type Locale, type SitePath, localePath } from "@/i18n";
import { ThemeToggle } from "./theme-toggle";

export const GITHUB_URL = "https://github.com/yishan-io/yishan-mono";
export const DOCS_URL = "/docs";
export const CHANGELOG_URL = "https://github.com/yishan-io/yishan-mono/releases";

export function Logo({ size = 36 }: { size?: number }) {
  // Two flat peaks, far and near, each a mask filled with a theme colour. Decorative: the brand name sits next to it.
  const width = Math.round(size * 1.5);
  const height = Math.round(width * 0.47);
  return (
    <span aria-hidden="true" className="relative inline-block shrink-0" style={{ width, height }}>
      <span className="logo-peak logo-peak-far" />
      <span className="logo-peak logo-peak-near" />
    </span>
  );
}

export function GitHubIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current">
      <path d="M12 .5C5.37.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58v-2.04c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49 1 .11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.53.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.25 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.83.58A12 12 0 0 0 24 12.5C24 5.87 18.63.5 12 .5Z" />
    </svg>
  );
}

function LanguageSwitcher({ locale, path, label }: { locale: Locale; path: SitePath; label: string }) {
  const options: { locale: Locale; name: string }[] = [
    { locale: "en", name: "EN" },
    { locale: "zh", name: "中文" },
  ];
  return (
    <nav aria-label={label} className="flex items-center rounded-full border border-line bg-raised p-0.5 text-xs">
      {options.map((option) => (
        <a
          key={option.locale}
          href={localePath(option.locale, path)}
          hrefLang={option.locale === "zh" ? "zh-CN" : "en"}
          aria-current={option.locale === locale ? "true" : undefined}
          className={`flex min-h-8 items-center rounded-full px-3 transition ${
            option.locale === locale ? "bg-line text-fg" : "text-muted hover:text-fg"
          }`}
        >
          {option.name}
        </a>
      ))}
    </nav>
  );
}

/** `path` is the page's path in every locale; leave it out on English-only pages such as the docs. */
export function SiteHeader({ locale, path, text }: { locale: Locale; path?: SitePath; text: Dictionary }) {
  const home = localePath(locale, "/");
  return (
    <header className="sticky top-0 z-40 border-b border-line/30 bg-canvas/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
        <a href={home} aria-label={text.nav.home} className="flex items-center gap-2.5">
          <Logo />
          <span className="text-base font-semibold tracking-wide">{locale === "zh" ? "移山" : "Yishan"}</span>
        </a>
        <nav aria-label="Main" className="hidden items-center gap-7 text-sm text-muted md:flex">
          <a href={`${home}#why`} className="link">
            {text.nav.why}
          </a>
          <a href={`${home}#principles`} className="link">
            {text.nav.principles}
          </a>
          <a href={DOCS_URL} className="link">
            {text.nav.docs}
          </a>
          <a href={CHANGELOG_URL} className="link">
            {text.nav.changelog}
          </a>
        </nav>
        <div className="flex items-center justify-end gap-2 md:min-w-24">
          <ThemeToggle label={text.nav.theme} />
          {path ? <LanguageSwitcher locale={locale} path={path} label={text.nav.language} /> : null}
        </div>
      </div>
    </header>
  );
}
