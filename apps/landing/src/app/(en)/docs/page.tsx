import { DocsShell } from "@/components/docs/docs-shell";
import { listDocs } from "@/docs/load";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Docs — Yishan",
  description: "How to install Yishan, where your data lives, and how memory works.",
};

export default function DocsIndex() {
  const docs = listDocs();
  return (
    <DocsShell docs={docs}>
      <h1 className="text-4xl font-semibold tracking-tight">Docs</h1>
      <p className="mt-4 max-w-2xl leading-7 text-muted">
        How Yishan works, what it keeps on your machine, and how to change it.
      </p>
      <ul className="mt-10 grid gap-3 sm:grid-cols-2">
        {docs.map((doc) => (
          <li key={doc.slug}>
            <a
              href={`/docs/${doc.slug}`}
              className="block h-full rounded-2xl border border-line bg-panel p-5 transition hover:-translate-y-0.5 hover:border-leaf/50"
            >
              <div className="font-medium text-fg">{doc.title}</div>
              <p className="mt-2 text-sm leading-6 text-muted">{doc.description}</p>
            </a>
          </li>
        ))}
      </ul>
    </DocsShell>
  );
}
