import type { DocMeta } from "@/docs/load";
import { getDictionary } from "@/i18n";
import { SiteFooter } from "../site-footer";
import { SiteHeader } from "../site-header";

/** Docs are English only for now; the shell uses the English header and footer. */
export function DocsShell({
  docs,
  activeSlug,
  children,
}: {
  docs: DocMeta[];
  activeSlug?: string;
  children: React.ReactNode;
}) {
  const text = getDictionary("en");
  return (
    <>
      <SiteHeader locale="en" text={text} />
      <div className="mx-auto grid max-w-6xl gap-10 px-6 pt-12 pb-24 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-14">
        <nav aria-label="Docs" className="md:sticky md:top-24 md:self-start">
          <a href="/docs" className="text-xs font-medium tracking-[0.18em] text-faint uppercase hover:text-fg">
            Docs
          </a>
          <ul className="mt-4 space-y-1 border-l border-line">
            {docs.map((doc) => {
              const active = doc.slug === activeSlug;
              return (
                <li key={doc.slug}>
                  <a
                    href={`/docs/${doc.slug}`}
                    aria-current={active ? "page" : undefined}
                    className={`-ml-px flex min-h-9 items-center border-l pl-4 text-sm transition ${
                      active ? "border-leaf text-fg" : "border-transparent text-muted hover:border-line hover:text-fg"
                    }`}
                  >
                    {doc.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        <main id="main" className="min-w-0">
          {children}
        </main>
      </div>
      <SiteFooter locale="en" text={text} />
    </>
  );
}
