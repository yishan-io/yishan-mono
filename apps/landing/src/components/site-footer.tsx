import { type Dictionary, type Locale, localePath } from "@/i18n";
import { CHANGELOG_URL, DOCS_URL, GITHUB_URL, Logo } from "./site-header";

export function SiteFooter({ locale, text }: { locale: Locale; text: Dictionary }) {
  const home = localePath(locale, "/");
  const columns = [
    {
      title: text.footer.product,
      links: [
        { label: text.nav.why, href: `${home}#why` },
        { label: text.nav.principles, href: `${home}#principles` },
        { label: text.nav.docs, href: DOCS_URL },
        { label: text.nav.changelog, href: CHANGELOG_URL },
        { label: "GitHub", href: GITHUB_URL },
      ],
    },
    {
      title: text.footer.company,
      links: [
        { label: text.footer.about, href: localePath(locale, "/about") },
        { label: text.footer.privacy, href: localePath(locale, "/privacy") },
        { label: text.footer.contact, href: "mailto:support@yishan.io" },
      ],
    },
  ];

  return (
    <footer className="border-t border-line bg-panel">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-[1fr_auto_auto] md:gap-16">
        <div className="max-w-sm">
          <div className="flex items-center gap-2.5">
            <Logo size={32} />
            <span className="font-semibold tracking-wide">{locale === "zh" ? "移山" : "Yishan"}</span>
          </div>
          <p className="mt-4 text-sm leading-6 text-muted">{text.footer.tagline}</p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <h2 className="text-xs font-medium tracking-[0.18em] text-faint uppercase">{column.title}</h2>
            <ul className="mt-4 space-y-1 text-sm text-muted">
              {column.links.map((link) => (
                <li key={link.label}>
                  <a href={link.href} className="link inline-flex min-h-8 items-center">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-5 text-xs text-faint sm:flex-row sm:justify-between">
          <span>{text.footer.copyright}</span>
          <span>{text.footer.slogan}</span>
        </div>
      </div>
    </footer>
  );
}
