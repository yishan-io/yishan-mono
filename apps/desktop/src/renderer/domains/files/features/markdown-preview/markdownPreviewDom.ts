import { openLink } from "@renderer/domains/browser";
import { enqueueWorkspaceErrorNotice } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { buildWorkspaceFileUrl } from "../../workspaceFileUrl";
import { type MarkdownOutlineData, extractMarkdownOutline } from "./markdownOutlineTree";
import { getTaskListItemChecked, isAbsoluteUrl, resolveRelativePath, toggleTaskListItem } from "./markdownTransform";

const workspaceImageUrlCache = new Map<string, string>();

async function openMarkdownLink(url: string): Promise<void> {
  const result = await openLink({ url });

  if (result.opened) {
    return;
  }

  enqueueWorkspaceErrorNotice({
    title: i18n.t("files.preview.linkFailed"),
    message: i18n.t("files.preview.linkFailedDetail", { reason: result.reason }),
  });
}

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

function resolveWorkspaceImageUrls(container: HTMLElement, worktreePath: string, fileDir: string): boolean {
  const images = Array.from(container.querySelectorAll("img"));
  for (const image of images) {
    const src = image.getAttribute("src");
    if (!src || isAbsoluteUrl(src)) {
      return true;
    }

    const cleanSrc = src.replace(/[?#].*$/, "");
    const relativePath = resolveRelativePath(fileDir, cleanSrc);
    const cacheKey = `${worktreePath}:${relativePath}`;
    const cachedUrl = workspaceImageUrlCache.get(cacheKey);

    if (cachedUrl) {
      image.src = cachedUrl;
      return true;
    }

    try {
      const protocolUrl = buildWorkspaceFileUrl({ workspaceWorktreePath: worktreePath, relativePath });
      workspaceImageUrlCache.set(cacheKey, protocolUrl);
      image.src = protocolUrl;
    } catch {
      // Leave original src on failure.
    }
  }

  return false;
}

/** Opens a workspace file a markdown link points to; `opposite` shows it beside the preview. */
export type OpenMarkdownFile = (path: string, options: { opposite: boolean }) => void;

/** Shows a web page in a browser tab beside the preview. */
export type OpenMarkdownUrlBeside = (url: string) => void;

function attachLinkHandlers(
  container: HTMLElement,
  worktreePath: string | undefined,
  fileDir: string,
  openFile: OpenMarkdownFile,
  openUrlBeside: OpenMarkdownUrlBeside,
): void {
  const links = Array.from(container.querySelectorAll("a[href]"));
  for (const link of links) {
    link.addEventListener("click", (event: Event) => {
      // Detect cmd+click (macOS) or ctrl+click (Windows/Linux) for opposite-pane open
      const isOppositeOpen = event instanceof MouseEvent && (event.metaKey || event.ctrlKey);

      event.preventDefault();
      const href = link.getAttribute("href");
      if (!href || href.startsWith("#")) {
        return;
      }

      if (isAbsoluteUrl(href)) {
        if (isOppositeOpen) {
          // Open external URL in a browser tab on the opposite pane
          openUrlBeside(href);
        } else {
          void openMarkdownLink(href);
        }
        return;
      }

      if (!worktreePath) {
        return;
      }

      const resolvedPath = resolveRelativePath(fileDir, href.replace(/[?#].*$/, ""));
      if (resolvedPath) {
        openFile(resolvedPath, { opposite: isOppositeOpen });
      }
    });
  }
}

function attachTaskListHandlers(
  container: HTMLElement,
  content: string,
  canEdit: boolean,
  onContentChange?: (content: string) => void,
): void {
  const checkboxes = Array.from(container.querySelectorAll<HTMLInputElement>("input[type='checkbox']"));
  for (const [index, checkbox] of checkboxes.entries()) {
    checkbox.disabled = !canEdit;
    if (!canEdit) {
      continue;
    }

    checkbox.addEventListener("click", (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      checkbox.focus();
      const currentChecked = getTaskListItemChecked(content, index);
      if (currentChecked === null) {
        return;
      }

      const nextContent = toggleTaskListItem(content, index, !currentChecked);
      if (nextContent !== content) {
        onContentChange?.(nextContent);
      }
    });
  }
}

export function postProcessMarkdownPreview({
  container,
  html,
  worktreePath,
  fileDir,
  canEdit,
  content,
  onContentChange,
  openFile,
  openUrlBeside,
}: {
  container: HTMLElement;
  html: string;
  worktreePath?: string;
  fileDir: string;
  canEdit: boolean;
  content: string;
  onContentChange?: (content: string) => void;
  openFile: OpenMarkdownFile;
  openUrlBeside: OpenMarkdownUrlBeside;
}): {
  mermaidBlocks: Array<{ id: string; code: string }>;
  outlineData: MarkdownOutlineData | null;
} {
  container.innerHTML = html;

  const mermaidBlocks = extractMermaidBlocks(container);

  if (worktreePath && resolveWorkspaceImageUrls(container, worktreePath, fileDir)) {
    return {
      mermaidBlocks,
      outlineData: null,
    };
  }

  attachLinkHandlers(container, worktreePath, fileDir, openFile, openUrlBeside);
  attachTaskListHandlers(container, content, canEdit, onContentChange);

  return {
    mermaidBlocks,
    outlineData: extractMarkdownOutline(container),
  };
}
