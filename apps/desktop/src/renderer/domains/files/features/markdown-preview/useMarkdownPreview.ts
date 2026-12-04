import { type RefObject, useEffect, useMemo, useState } from "react";
import { type MarkdownOutlineData, extractMarkdownOutline } from "./markdownOutline";
import { parseMarkdownToHtml } from "./markdownParser";
import { parseFrontmatter } from "./markdownTransform";
import { extractMermaidBlocks } from "./mermaidBlocks";

const NO_OUTLINE: MarkdownOutlineData = { items: [], entries: [] };

/** Renders markdown into the container and tells what is in it. */
export function useMarkdownPreview(content: string, containerRef: RefObject<HTMLElement | null>) {
  const { metadata, body } = useMemo(() => parseFrontmatter(content), [content]);
  const [html, setHtml] = useState("");
  const [mermaidBlocks, setMermaidBlocks] = useState<Array<{ id: string; code: string }>>([]);
  const [outline, setOutline] = useState(NO_OUTLINE);

  useEffect(() => {
    let isCurrent = true;
    void parseMarkdownToHtml(body)
      .catch((error) => {
        console.error("Failed to render markdown", error);
        return '<p style="color: red;">Failed to render markdown</p>';
      })
      .then((parsed) => {
        if (isCurrent) setHtml(parsed);
      });
    return () => {
      isCurrent = false;
    };
  }, [body]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = html;
    setMermaidBlocks(extractMermaidBlocks(container));
    setOutline(extractMarkdownOutline(container));
  }, [html, containerRef]);

  return { metadata, body, mermaidBlocks, outline };
}
