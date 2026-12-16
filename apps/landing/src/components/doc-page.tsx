import type { DocBlock, DocPage as DocPageContent } from "@/content/document";
import { getDictionary, type Locale, type SitePath } from "@/i18n";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

function Block({ block }: { block: DocBlock }) {
  if (block.type === "h2") {
    return <h2 className="mt-12 text-xl font-semibold tracking-tight">{block.text}</h2>;
  }
  if (block.type === "list") {
    return (
      <ul className="mt-5 space-y-4">
        {block.items.map((item) => (
          <li key={item.text} className="border-l-2 border-leaf/50 pl-4 leading-7 text-muted">
            {item.lead ? <span className="font-medium text-fg">{item.lead} </span> : null}
            {item.text}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className="mt-4 leading-7 text-muted">
      {block.text}
      {block.link ? (
        <>
          {" "}
          <a href={block.link.href} className="text-leaf underline-offset-4 hover:underline">
            {block.link.label}
          </a>
          .
        </>
      ) : null}
    </p>
  );
}

export function DocPage({ locale, path, content }: { locale: Locale; path: SitePath; content: DocPageContent }) {
  const text = getDictionary(locale);
  return (
    <>
      <SiteHeader locale={locale} path={path} text={text} />
      <main id="main" className="mx-auto max-w-2xl px-6 pt-20 pb-28">
        <h1 className="text-4xl font-semibold tracking-tight">{content.title}</h1>
        {content.updated ? <p className="mt-3 text-sm text-faint">{content.updated}</p> : null}
        <div className="mt-8">
          {content.blocks.map((block, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static content, never reordered.
            <Block key={i} block={block} />
          ))}
        </div>
      </main>
      <SiteFooter locale={locale} text={text} />
    </>
  );
}
