import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Marked } from "marked";

/** Docs live as Markdown files in apps/landing/content/docs, one page per file. */
const DOCS_DIR = path.join(process.cwd(), "content", "docs");

export type DocMeta = {
  slug: string;
  title: string;
  description: string;
  order: number;
};

export type Doc = DocMeta & { html: string };

/** Turns heading text into a URL fragment, e.g. "2. Connect a model" -> "2-connect-a-model". */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** Markdown renderer that gives h2 and h3 an id, so pages can link to a section. */
const markdown = new Marked({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      const id = depth === 2 || depth === 3 ? ` id="${slugify(text)}"` : "";
      return `<h${depth}${id}>${text}</h${depth}>\n`;
    },
  },
});

function parseFrontmatter(source: string): { data: Record<string, string>; body: string } {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(source);
  if (!match?.[1]) {
    return { data: {}, body: source };
  }
  const data: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const sep = line.indexOf(":");
    if (sep > 0) {
      data[line.slice(0, sep).trim()] = line.slice(sep + 1).trim();
    }
  }
  return { data, body: source.slice(match[0].length) };
}

function readDoc(file: string): Doc {
  const source = readFileSync(path.join(DOCS_DIR, file), "utf8");
  const { data, body } = parseFrontmatter(source);
  const slug = file.replace(/\.md$/, "");
  if (!data.title) {
    throw new Error(`docs/${file} is missing a title in its frontmatter`);
  }
  return {
    slug,
    title: data.title,
    description: data.description ?? "",
    order: Number(data.order ?? 999),
    html: markdown.parse(body, { async: false }),
  };
}

/** Every doc page, in sidebar order. */
export function listDocs(): Doc[] {
  return readdirSync(DOCS_DIR)
    .filter((file) => file.endsWith(".md"))
    .map(readDoc)
    .sort((a, b) => a.order - b.order);
}

export function getDoc(slug: string): Doc | undefined {
  return listDocs().find((doc) => doc.slug === slug);
}
