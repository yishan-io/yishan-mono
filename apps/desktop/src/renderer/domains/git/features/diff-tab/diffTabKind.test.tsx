// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type OpenDiffSessionInput, diffSessionKey, diffSessionStore } from "../../state/diffSessionStore";
import { diffTabKind } from "./diffTabKind";

const mocks = vi.hoisted(() => ({ openWorkspaceFile: vi.fn() }));

vi.mock("@renderer/domains/files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/files")>()),
  openWorkspaceFile: mocks.openWorkspaceFile,
}));
vi.mock("./FileDiffViewer", () => ({
  FileDiffViewer: (props: {
    filePath: string;
    oldContent: string;
    newContent: string;
    onOpenFile?: (p: string) => void;
  }) => (
    <button type="button" data-testid="file-diff" onClick={() => props.onOpenFile?.("opened.ts")}>
      {props.filePath}|{props.oldContent}|{props.newContent}
    </button>
  ),
}));
vi.mock("./MultiFileDiffViewer", () => ({
  MultiFileDiffViewer: (props: { files: { path: string }[]; onOpenFile?: (p: string) => void }) => (
    <button type="button" data-testid="multi-diff" onClick={() => props.onOpenFile?.("from-list.ts")}>
      {props.files.map((file) => file.path).join(",")}
    </button>
  ),
}));

const initial = diffSessionStore.getState();
const element = (node: ReactNode) => node as ReactElement;
const open = (path: string, overrides: Partial<OpenDiffSessionInput> = {}) =>
  diffSessionStore.getState().open({
    workspaceId: "w1",
    path,
    source: { kind: "workspace" },
    oldContent: "old",
    newContent: "new",
    isPreview: false,
    ...overrides,
  });

afterEach(() => {
  cleanup();
  diffSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

describe("diffTabKind", () => {
  it("offers one session per diff with a 'diff: name' title and its preview mark", () => {
    const key = open("src/a.ts", { isPreview: true });
    open("1 files changed", { workspaceId: "w2" });

    expect(diffTabKind.getSessions()).toEqual([
      { key, workspaceId: "w1", title: "diff: a.ts", shouldSelect: true, replaces: undefined, isPreview: true },
      {
        key: diffSessionKey("w2", "1 files changed"),
        workspaceId: "w2",
        title: "diff: 1 files changed",
        shouldSelect: true,
        replaces: undefined,
        isPreview: false,
      },
    ]);
  });

  it("notifies subscribers when a session changes and stops after unsubscribe", () => {
    const listener = vi.fn();
    const stop = diffTabKind.subscribe(listener);

    open("a.ts");
    expect(listener).toHaveBeenCalled();

    listener.mockClear();
    stop();
    open("b.ts");
    expect(listener).not.toHaveBeenCalled();
  });

  it("removes the session when the tab is closed", () => {
    const key = open("a.ts");

    diffTabKind.onClose(key);

    expect(diffSessionStore.getState().sessions[key]).toBeUndefined();
  });

  it("drops the reveal request and the replaced key once revealed", () => {
    const first = open("a.ts", { isPreview: true });
    const key = open("b.ts", { isPreview: true });
    expect(diffSessionStore.getState().sessions[key]).toMatchObject({ shouldSelect: true, replaces: first });

    diffTabKind.onRevealed?.(key);

    expect(diffSessionStore.getState().sessions[key]).toMatchObject({ shouldSelect: false, replaces: undefined });
  });

  it("ends the preview of a session when the tab is promoted", () => {
    const key = open("a.ts", { isPreview: true });

    diffTabKind.onPromote?.(key);

    expect(diffSessionStore.getState().sessions[key]?.isPreview).toBe(false);
  });

  describe("render", () => {
    const shown = { active: true };

    it("renders the viewer from the session's path and content, and opens a file in the session's workspace", () => {
      const key = open("src/a.ts", { workspaceId: "w2", oldContent: "O", newContent: "N" });

      render(element(diffTabKind.render(key, shown)));

      const viewer = screen.getByTestId("file-diff");
      expect(viewer.textContent).toBe("src/a.ts|O|N");
      viewer.click();
      expect(mocks.openWorkspaceFile).toHaveBeenCalledWith({ workspaceId: "w2", path: "opened.ts", isPreview: true });
    });

    it("renders the multi-file viewer for a session with files", () => {
      const key = open("2 files changed", {
        files: [
          { path: "a.ts", oldContent: "", newContent: "", changeKind: "added", additions: 0, deletions: 0 },
          { path: "b.ts", oldContent: "", newContent: "", changeKind: "added", additions: 0, deletions: 0 },
        ],
      });

      render(element(diffTabKind.render(key, shown)));

      expect(screen.getByTestId("multi-diff").textContent).toBe("a.ts,b.ts");
      expect(screen.queryByTestId("file-diff")).toBeNull();
    });

    it("follows the session's content and renders nothing once the session is gone", () => {
      const key = open("a.ts");
      const { container } = render(element(diffTabKind.render(key, shown)));
      expect(screen.getByTestId("file-diff").textContent).toBe("a.ts|old|new");

      diffSessionStore.getState().setContent(key, { oldContent: "o2", newContent: "n2" });
      return Promise.resolve()
        .then(() => {
          expect(screen.getByTestId("file-diff").textContent).toBe("a.ts|o2|n2");
          diffSessionStore.getState().remove(key);
        })
        .then(() => {
          expect(container.textContent).toBe("");
        });
    });
  });
});
