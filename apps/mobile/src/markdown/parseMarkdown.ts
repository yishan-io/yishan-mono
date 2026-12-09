import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const processor = unified().use(remarkParse).use(remarkGfm);

/** Parses Markdown (with GitHub's tables, task lists and strikethrough) into its syntax tree. */
export function parseMarkdown(text: string): Root {
  return processor.parse(text);
}
