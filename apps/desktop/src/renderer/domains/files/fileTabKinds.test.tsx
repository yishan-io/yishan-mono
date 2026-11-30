// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fileTabKind, mediaTabKind } from "./fileTabKinds";
import { fileSessionKey, fileSessionStore } from "./state/fileSessionStore";

vi.mock("@renderer/domains/workspace", () => ({
  useWorkspace: (id: string) => (id === "w1" ? { id, worktreePath: "/work/one" } : { id, worktreePath: "/work/two" }),
}));
vi.mock("@renderer/domains/project", () => ({ useLastUsedExternalAppId: () => undefined }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("./features/file-editor/FileEditor", () => ({
  FileEditor: (props: {
    workspaceId?: string;
    path: string;
    content: string;
    worktreePath?: string;
    isDeleted?: boolean;
  }) => (
    <div
      data-testid="file-editor"
      data-workspace={props.workspaceId}
      data-path={props.path}
      data-worktree={props.worktreePath}
      data-deleted={String(props.isDeleted)}
    >
      {props.content}
    </div>
  ),
}));
vi.mock("./features/file-editor/UnsupportedFileView", () => ({
  UnsupportedFileView: (props: { path: string; hint?: string }) => (
    <div data-testid="unsupported" data-hint={props.hint}>
      {props.path}
    </div>
  ),
}));
vi.mock("./features/file-editor/ImagePreview", () => ({
  ImagePreview: (props: { dataUrl: string }) => <div data-testid="image" data-url={props.dataUrl} />,
}));
vi.mock("./features/file-editor/VideoPreview", () => ({
  VideoPreview: (props: { dataUrl: string }) => <div data-testid="video" data-url={props.dataUrl} />,
}));
vi.mock("./features/file-editor/AudioPreview", () => ({
  AudioPreview: (props: { dataUrl: string }) => <div data-testid="audio" data-url={props.dataUrl} />,
}));

const initial = fileSessionStore.getState();
const element = (node: ReactNode) => node as ReactElement;
const open = (path: string, workspaceId = "w1", extra: Record<string, unknown> = {}) =>
  fileSessionStore.getState().open({ workspaceId, path, view: "file", preview: false, ...extra });

afterEach(() => {
  cleanup();
  fileSessionStore.setState(initial, true);
});

describe("fileTabKind and mediaTabKind", () => {
  it("offer one session per file in their own kind, with title, preview and modified marks", () => {
    const file = open("src/a.ts", "w1", { content: "a", preview: true });
    open("assets/logo.png", "w1", { view: "media" });
    fileSessionStore.getState().setContent(file, "edited");

    expect(fileTabKind.getSessions()).toEqual([
      {
        key: file,
        workspaceId: "w1",
        title: "a.ts",
        reveal: true,
        replaces: undefined,
        preview: false,
        modified: true,
      },
    ]);
    expect(mediaTabKind.getSessions()).toMatchObject([
      { key: fileSessionKey("w1", "assets/logo.png"), title: "logo.png", modified: false },
    ]);
  });

  it("notifies subscribers when a session changes and stops after unsubscribe", () => {
    const listener = vi.fn();
    const stop = fileTabKind.subscribe(listener);

    open("a.ts");
    expect(listener).toHaveBeenCalled();

    listener.mockClear();
    stop();
    open("b.ts");
    expect(listener).not.toHaveBeenCalled();
  });

  it("removes the session when the tab is closed, with its content", () => {
    const key = open("a.ts", "w1", { content: "a" });

    fileTabKind.onClose(key);

    expect(fileSessionStore.getState().sessions[key]).toBeUndefined();
  });

  it("drops the reveal request and the replaced key once revealed", () => {
    const first = open("a.ts", "w1", { preview: true });
    const key = open("b.ts", "w1", { preview: true });
    expect(fileSessionStore.getState().sessions[key]).toMatchObject({ reveal: true, replaces: first });

    fileTabKind.onRevealed?.(key);

    expect(fileSessionStore.getState().sessions[key]).toMatchObject({ reveal: false, replaces: undefined });
  });

  it("ends the preview of a session when the tab is promoted", () => {
    const key = open("a.ts", "w1", { preview: true });

    fileTabKind.onPromote?.(key);

    expect(fileSessionStore.getState().sessions[key]?.preview).toBe(false);
  });

  describe("render", () => {
    const shown = { focusRequestKey: 0, active: true };

    it("renders the editor from the session, with the session's workspace paths", () => {
      const key = open("src/a.ts", "w2", { content: "hello" });
      fileSessionStore.getState().applyDisk(key, { content: "", deleted: true });

      render(element(fileTabKind.render(key, shown)));

      const editor = screen.getByTestId("file-editor");
      expect(editor.dataset).toMatchObject({
        workspace: "w2",
        path: "src/a.ts",
        worktree: "/work/two",
        deleted: "true",
      });
    });

    it("renders the unsupported view for the type and the size reason", () => {
      const byType = open("data.sqlite", "w1", { unsupported: "type" });
      const bySize = open("big.log", "w1", { content: "", unsupported: "size" });

      const { rerender } = render(element(fileTabKind.render(byType, shown)));
      expect(screen.getByTestId("unsupported").dataset.hint).toBe("files.unsupported.hint");
      expect(screen.queryByTestId("file-editor")).toBeNull();

      rerender(element(fileTabKind.render(bySize, shown)));
      expect(screen.getByTestId("unsupported").dataset.hint).toBe("files.unsupported.hintLarge");
    });

    it.each([
      ["a.png", "image"],
      ["a.mp4", "video"],
      ["a.mp3", "audio"],
    ])("renders %s with the %s preview, with a URL built from the session's workspace", (path, testId) => {
      const key = open(path, "w2", { view: "media" });

      render(element(mediaTabKind.render(key, shown)));

      const url = screen.getByTestId(testId).dataset.url ?? "";
      expect(url).toContain(encodeURIComponent("/work/two"));
      expect(url).toContain(encodeURIComponent(path));
    });

    it("renders nothing once the session is gone, and hides a tab that is not shown", () => {
      const key = open("a.ts", "w1", { content: "a" });
      const { container, rerender } = render(element(fileTabKind.render(key, { ...shown, active: false })));
      expect(
        (container.firstChild as HTMLElement).style.display ||
          getComputedStyle(container.firstChild as Element).display,
      ).toBe("none");

      fileTabKind.onClose(key);
      rerender(element(fileTabKind.render(key, shown)));
      expect(container.firstChild).toBeNull();
    });
  });
});
