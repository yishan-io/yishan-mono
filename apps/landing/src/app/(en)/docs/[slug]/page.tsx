import { DocsShell } from "@/components/docs/docs-shell";
import { getDoc, listDocs } from "@/docs/load";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

type Params = { slug: string };

export function generateStaticParams(): Params[] {
  return listDocs().map((doc) => ({ slug: doc.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const doc = getDoc((await params).slug);
  return doc ? { title: `${doc.title} — Yishan Docs`, description: doc.description } : {};
}

export default async function DocPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const doc = getDoc(slug);
  if (!doc) {
    notFound();
  }
  return (
    <DocsShell docs={listDocs()} activeSlug={doc.slug}>
      <article className="doc-prose">
        <h1>{doc.title}</h1>
        {/* Docs are our own Markdown, rendered at build time. */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: trusted, build-time content */}
        <div dangerouslySetInnerHTML={{ __html: doc.html }} />
      </article>
    </DocsShell>
  );
}
