/** Takes the Mermaid diagrams out of rendered markdown, leaving a placeholder for each to be drawn in. */
export function extractMermaidBlocks(container: HTMLElement): Array<{ id: string; code: string }> {
  const mermaidPres = new Set<HTMLElement>();
  for (const pre of Array.from(container.querySelectorAll("pre.mermaid"))) {
    mermaidPres.add(pre as HTMLElement);
  }

  for (const codeEl of Array.from(container.querySelectorAll("pre code.language-mermaid"))) {
    const pre = codeEl.closest("pre");
    if (pre) {
      mermaidPres.add(pre as HTMLElement);
    }
  }

  const blocks: Array<{ id: string; code: string }> = [];
  let mermaidIndex = 0;
  for (const pre of mermaidPres) {
    const code = pre.textContent?.replace(/\n$/, "") ?? "";
    const id = `mermaid-placeholder-${mermaidIndex}`;
    const placeholder = document.createElement("div");
    placeholder.setAttribute("data-mermaid-id", id);
    pre.replaceWith(placeholder);
    blocks.push({ id, code });
    mermaidIndex += 1;
  }

  return blocks;
}
