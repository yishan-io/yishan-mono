// @vitest-environment jsdom

import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { postProcessMarkdownPreview } from "./markdownPreviewDom";

const openTabMock = vi.fn();
const openFileMock = vi.fn();
const buildWorkspaceFileUrlMock = vi.fn();
const openLinkMock = vi.fn();
const enqueueWorkspaceErrorNoticeMock = vi.fn();

vi.mock("@renderer/domains/browser", () => ({
  openLink: (options: { url: string }) => openLinkMock(options),
}));

vi.mock("@renderer/domains/files/workspaceFileUrl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/files/workspaceFileUrl")>()),
  buildWorkspaceFileUrl: (options: { workspaceWorktreePath: string; relativePath: string }) =>
    buildWorkspaceFileUrlMock(options),
}));

vi.mock("@renderer/domains/workbench", () => ({
  TAB_FOCUS_REQUEST_EVENT: "yishan-tab-focus-request",
  openTab: (input: unknown) => openTabMock(input),
  openTabInOppositePane: (input: unknown) => openTabMock(input),
  createFixedRuntimeLayer: vi.fn(() => ({
    register: vi.fn(),
    attach: vi.fn(),
    detach: vi.fn(),
    remove: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@renderer/domains/workspace/state/workspaceLifecycleNoticeStore", () => ({
  enqueueWorkspaceErrorNotice: (notice: { title: string; message: string }) => enqueueWorkspaceErrorNoticeMock(notice),
}));

describe("postProcessMarkdownPreview", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    buildWorkspaceFileUrlMock.mockReset();
    openTabMock.mockReset();
    openFileMock.mockReset();
    openLinkMock.mockReset();
    enqueueWorkspaceErrorNoticeMock.mockReset();
    buildWorkspaceFileUrlMock.mockImplementation(
      ({ workspaceWorktreePath, relativePath }) => `workspace://${workspaceWorktreePath}/${relativePath}`,
    );
    openLinkMock.mockResolvedValue({ opened: true });
  });

  it("extracts mermaid placeholders and keeps link and task-list handlers working after image rewrite", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const onContentChange = vi.fn();

    const result = postProcessMarkdownPreview({
      container,
      html: `
        <h1>Title</h1>
        <pre><code class="language-mermaid">graph TD\nA-->B\n</code></pre>
        <img src="./diagram.png" alt="Diagram" />
        <a href="./guide.md">Guide</a>
        <ul><li><input type="checkbox" checked /> Task</li></ul>
      `,
      worktreePath: "/workspace",
      fileDir: "docs/reference",
      canEdit: true,
      content: "- [x] Task",
      onContentChange,
      openFile: openFileMock,
    });

    expect(result.mermaidBlocks).toEqual([{ id: "mermaid-placeholder-0", code: "graph TD\nA-->B" }]);
    expect(container.querySelector("[data-mermaid-id='mermaid-placeholder-0']")).toBeTruthy();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "workspace:///workspace/docs/reference/diagram.png",
    );
    expect(result.outlineData).not.toBeNull();
    expect(result.outlineData?.entries.map((entry) => entry.title)).toEqual(["Title"]);

    const link = container.querySelector("a") as HTMLAnchorElement;
    const linkClickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(linkClickEvent);
    expect(openFileMock).toHaveBeenCalledWith("docs/reference/guide.md", { opposite: false });

    const checkbox = container.querySelector("input") as HTMLInputElement;
    fireEvent.click(checkbox);
    expect(onContentChange).toHaveBeenCalledWith("- [ ] Task");
    expect(document.activeElement).toBe(checkbox);
  });

  it("preserves the original early-return behavior when image processing hits an absolute URL", () => {
    const container = document.createElement("div");
    const onContentChange = vi.fn();

    const result = postProcessMarkdownPreview({
      container,
      html: `
        <h1>Title</h1>
        <pre class="mermaid">graph TD\nA-->B\n</pre>
        <img src="https://example.com/hero.png" alt="Remote" />
        <img src="./diagram.png" alt="Local" />
        <a href="./guide.md">Guide</a>
        <ul><li><input type="checkbox" checked /> Task</li></ul>
      `,
      worktreePath: "/workspace",
      fileDir: "docs/reference",
      canEdit: true,
      content: "- [x] Task",
      onContentChange,
      openFile: openFileMock,
    });

    expect(container.querySelector("[data-mermaid-id='mermaid-placeholder-0']")).toBeTruthy();
    expect(container.querySelectorAll("img")[1]?.getAttribute("src")).toBe("./diagram.png");

    fireEvent.click(container.querySelector("a") as HTMLAnchorElement);
    fireEvent.click(container.querySelector("input") as HTMLInputElement);

    expect(openFileMock).not.toHaveBeenCalled();
    expect(onContentChange).not.toHaveBeenCalled();
  });

  it("asks for the opposite pane on cmd+click and opens external links beside the preview in a browser tab", () => {
    const container = document.createElement("div");
    postProcessMarkdownPreview({
      container,
      html: `<a href="./guide.md">Guide</a><a href="https://example.com">Web</a>`,
      worktreePath: "/workspace",
      fileDir: "docs",
      canEdit: false,
      content: "",
      openFile: openFileMock,
    });

    const [fileLink, webLink] = Array.from(container.querySelectorAll("a"));
    fireEvent.click(fileLink as HTMLAnchorElement, { metaKey: true });
    fireEvent.click(webLink as HTMLAnchorElement, { metaKey: true });

    expect(openFileMock).toHaveBeenCalledWith("docs/guide.md", { opposite: true });
    expect(openTabMock).toHaveBeenCalledWith({ kind: "browser", url: "https://example.com" });
  });
});
