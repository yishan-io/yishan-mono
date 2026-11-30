// @vitest-environment jsdom

import { TabsProvider, inertTabsApi } from "@renderer/app/contracts/tabs";
import { fileTreeStore } from "@renderer/domains/files";
import { renderWithAppTheme } from "@renderer/testUtils/renderWithAppTheme";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentMarkdownContent } from "./AgentMarkdownContent";

const initialFileTreeState = fileTreeStore.getState();

beforeEach(() => {
  fileTreeStore.setState({ requestSelectFolderInFileTree: mocked.selectFolderInFileTree });
});

const mocked = vi.hoisted(() => ({
  openBrowser: vi.fn((): string | undefined => undefined),
  openLink: vi.fn(),
  openChatFileTab: vi.fn(async (): Promise<string | null> => null),
  openInOppositePane: vi.fn(),
  notifyChatFileWorkspaceUnavailable: vi.fn(),
  selectFolderInFileTree: vi.fn(),
  parse: vi.fn<(content: string) => Promise<string>>(),
  renderMermaid: vi.fn<(code: string, options: { isDark: boolean; fontFamily: string }) => Promise<string>>(),
  workspaceState: { workspaces: [] as Array<{ id: string; worktreePath?: string | null }>, selectedWorkspaceId: "" },
}));

vi.mock("@renderer/domains/files/features/markdown-preview/markdownService", () => ({
  markdownService: {
    parse: mocked.parse,
  },
}));

vi.mock("@renderer/domains/files/features/markdown-preview/mermaidIframeRenderer", () => ({
  mermaidIframeRenderer: {
    render: mocked.renderMermaid,
  },
}));

vi.mock("@renderer/domains/browser", () => ({
  openBrowser: mocked.openBrowser,
  openLink: mocked.openLink,
}));

vi.mock("../../../../../domains/agent/commands/agentChatCommands", () => ({
  notifyChatFileWorkspaceUnavailable: mocked.notifyChatFileWorkspaceUnavailable,
  openChatFileTab: mocked.openChatFileTab,
}));

vi.mock("../../../../../domains/workspace/state/workspaceLookups", async () =>
  (await import("../../../../../domains/workspace/state/workspaceLookups.testUtils")).createWorkspaceLookupsMock(
    () => mocked.workspaceState.workspaces as never,
  ),
);
afterEach(() => {
  cleanup();
  fileTreeStore.setState(initialFileTreeState, true);
  vi.clearAllMocks();
  mocked.workspaceState.workspaces = [];
  mocked.workspaceState.selectedWorkspaceId = "";
});

describe("AgentMarkdownContent", () => {
  it("renders streaming text without invoking the markdown parser", async () => {
    renderWithAppTheme(<AgentMarkdownContent content="**streaming**" renderMode="streaming" />);

    expect(screen.getByText("**streaming**")).toBeTruthy();

    await waitFor(() => {
      expect(mocked.parse).not.toHaveBeenCalled();
    });
  });

  it("keeps file-link underlines hidden until hover", async () => {
    mocked.parse.mockResolvedValueOnce("<p><code>src/example.ts</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`src/example.ts`" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector<HTMLElement>(".file-link");
    expect(fileLink?.style.textDecoration).toBe("");
    expect(fileLink?.style.cursor).toBe("pointer");
  });

  it("strips line ranges before opening a file link", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.parse.mockResolvedValueOnce("<p><code>.github/pull_request_template.md:32-37</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`.github/pull_request_template.md:32-37`" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    expect(fileLink.textContent).toBe(".github/pull_request_template.md");
    expect(container.querySelector(".file-line-range")?.textContent).toBe(":32-37");
    expect(container.textContent).toContain(".github/pull_request_template.md:32-37");

    fireEvent.click(fileLink);

    expect(mocked.openChatFileTab).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      relativePath: ".github/pull_request_template.md",
    });
  });

  it("still parses finalized markdown content", async () => {
    mocked.parse.mockResolvedValueOnce("<p><strong>done</strong></p>");

    renderWithAppTheme(<AgentMarkdownContent content="**done**" renderMode="final" />);

    await waitFor(() => {
      expect(mocked.parse).toHaveBeenCalledWith("**done**");
    });
  });

  it("renders mermaid fenced code blocks as diagrams", async () => {
    mocked.renderMermaid.mockResolvedValueOnce(
      '<svg data-testid="mermaid-svg" xmlns="http://www.w3.org/2000/svg"><text>diagram</text></svg>',
    );
    mocked.parse.mockResolvedValueOnce('<pre class="mermaid">graph TD\nA--&gt;B</pre>');

    const { container } = renderWithAppTheme(<AgentMarkdownContent content="```mermaid\ngraph TD\nA-->B\n```" />);

    await waitFor(() => {
      expect(container.querySelector('[data-mermaid-id="mermaid-placeholder-0"]')).not.toBeNull();
      expect(container.querySelector("svg")).not.toBeNull();
    });

    expect(mocked.renderMermaid).toHaveBeenCalledWith(
      "graph TD\nA-->B",
      expect.objectContaining({ isDark: expect.any(Boolean), fontFamily: expect.any(String) }),
    );
  });

  it("selects a folder path ending with / in the file tree instead of opening a file tab", async () => {
    mocked.parse.mockResolvedValueOnce("<p><code>apps/desktop/src/</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`apps/desktop/src/`" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    expect(mocked.selectFolderInFileTree).toHaveBeenCalledWith("apps/desktop/src");
  });

  it("selects a path without extension as a folder in the file tree", async () => {
    mocked.parse.mockResolvedValueOnce("<p><code>apps/desktop/src</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`apps/desktop/src`" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    expect(mocked.selectFolderInFileTree).toHaveBeenCalledWith("apps/desktop/src");
  });

  it("selects .my-context/ path as a folder in the file tree", async () => {
    mocked.parse.mockResolvedValueOnce("<p><code>.my-context/tasks/</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`.my-context/tasks/`" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    expect(mocked.selectFolderInFileTree).toHaveBeenCalledWith(".my-context/tasks");
  });

  it("keeps opening file tabs for paths with known extensions", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.parse.mockResolvedValueOnce("<p><code>apps/desktop/src/index.ts</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`apps/desktop/src/index.ts`" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    expect(mocked.openChatFileTab).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      relativePath: "apps/desktop/src/index.ts",
    });
    expect(mocked.selectFolderInFileTree).not.toHaveBeenCalled();
  });

  it("resolves chat file opens through the workspace before opening the tab", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.workspaceState.selectedWorkspaceId = "workspace-1";
    mocked.parse.mockResolvedValueOnce("<p><code>apps/desktop/src/index.ts</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`apps/desktop/src/index.ts`" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    expect(mocked.openChatFileTab).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      relativePath: "apps/desktop/src/index.ts",
    });
  });

  it("resolves cmd+click chat file opens into the opposite pane", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.workspaceState.selectedWorkspaceId = "workspace-1";
    mocked.parse.mockResolvedValueOnce("<p><code>apps/desktop/src/index.ts</code></p>");

    mocked.openChatFileTab.mockResolvedValueOnce("file-key");

    const { container } = renderWithAppTheme(
      <TabsProvider value={{ ...inertTabsApi, select: () => {}, openInOppositePane: mocked.openInOppositePane }}>
        <AgentMarkdownContent content="`apps/desktop/src/index.ts`" workspacePath="/project" />
      </TabsProvider>,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink, { metaKey: true });

    expect(mocked.openChatFileTab).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      relativePath: "apps/desktop/src/index.ts",
    });
    await waitFor(() => expect(mocked.openInOppositePane).toHaveBeenCalledWith("file-key"));
  });

  it("maps subdirectory-cwd transcripts to the workspace root and re-relativizes paths", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.workspaceState.selectedWorkspaceId = "workspace-1";
    mocked.parse.mockResolvedValueOnce("<p><code>db/index.ts</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`db/index.ts`" workspacePath="/project/src" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    // Path was resolved against the subdir cwd, then re-based on the workspace root.
    expect(mocked.openChatFileTab).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      relativePath: "src/db/index.ts",
    });
  });

  it("does not open a file when no workspace owns the transcript cwd", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.parse.mockResolvedValueOnce("<p><code>src/a.ts</code></p>");

    const { container } = renderWithAppTheme(<AgentMarkdownContent content="`src/a.ts`" workspacePath="/elsewhere" />);

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    expect(mocked.openChatFileTab).not.toHaveBeenCalled();
    expect(mocked.notifyChatFileWorkspaceUnavailable).toHaveBeenCalledOnce();
  });

  it("does not open a file in the opposite pane when no workspace owns the transcript cwd", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.parse.mockResolvedValueOnce("<p><code>src/a.ts</code></p>");

    const { container } = renderWithAppTheme(<AgentMarkdownContent content="`src/a.ts`" workspacePath="/elsewhere" />);

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    fireEvent.click(container.querySelector(".file-link") as HTMLElement, { metaKey: true });

    expect(mocked.openInOppositePane).not.toHaveBeenCalled();
    expect(mocked.openChatFileTab).not.toHaveBeenCalled();
    expect(mocked.notifyChatFileWorkspaceUnavailable).toHaveBeenCalledOnce();
  });

  it("does not treat URLs as folders", async () => {
    mocked.parse.mockResolvedValueOnce("<p><a href='https://example.com/dir/'>link</a></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="[link](https://example.com/dir/)" workspacePath="/project" />,
    );

    await waitFor(() => {
      expect(container.querySelector("a")).not.toBeNull();
    });

    const anchor = container.querySelector("a") as HTMLElement;
    fireEvent.click(anchor);

    expect(mocked.selectFolderInFileTree).not.toHaveBeenCalled();
  });

  it("treats extensionless dotfiles like .eslintrc as files, not folders", async () => {
    mocked.workspaceState.workspaces = [{ id: "workspace-1", worktreePath: "/project" }];
    mocked.parse.mockResolvedValueOnce("<p><code>.eslintrc</code></p>");

    const { container } = renderWithAppTheme(<AgentMarkdownContent content="`.eslintrc`" workspacePath="/project" />);

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    expect(mocked.openChatFileTab).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: ".eslintrc" });
    expect(mocked.selectFolderInFileTree).not.toHaveBeenCalled();
  });

  it("resolves ../ in folder paths before selecting in tree", async () => {
    mocked.parse.mockResolvedValueOnce("<p><code>../sibling-dir/</code></p>");

    const { container } = renderWithAppTheme(
      <AgentMarkdownContent content="`../sibling-dir/`" workspacePath="/project/apps/desktop" />,
    );

    await waitFor(() => {
      expect(container.querySelector(".file-link")).not.toBeNull();
    });

    const fileLink = container.querySelector(".file-link") as HTMLElement;
    fireEvent.click(fileLink);

    // When the resolved path starts with workspacePath, the prefix is stripped.
    // For ../ paths that go above workspacePath, the full resolved absolute path is passed.
    expect(mocked.selectFolderInFileTree).toHaveBeenCalledWith("/project/apps/sibling-dir");
  });

  it("opens a plain web link through the link setting and a cmd+click one in a browser tab beside the chat", async () => {
    mocked.parse.mockResolvedValue('<p><a href="https://example.com/docs">docs</a></p>');
    mocked.openBrowser.mockReturnValueOnce("browser-key");

    const { container } = renderWithAppTheme(
      <TabsProvider value={{ ...inertTabsApi, select: () => {}, openInOppositePane: mocked.openInOppositePane }}>
        <AgentMarkdownContent content="[docs](https://example.com/docs)" workspacePath="/project" />
      </TabsProvider>,
    );
    await waitFor(() => {
      expect(container.querySelector("a")).not.toBeNull();
    });
    const link = container.querySelector("a") as HTMLElement;

    fireEvent.click(link);
    expect(mocked.openLink).toHaveBeenCalledWith({ url: "https://example.com/docs" });
    expect(mocked.openBrowser).not.toHaveBeenCalled();

    fireEvent.click(link, { metaKey: true });
    expect(mocked.openBrowser).toHaveBeenCalledWith({ url: "https://example.com/docs" });
    expect(mocked.openInOppositePane).toHaveBeenCalledWith("browser-key");
  });
});
