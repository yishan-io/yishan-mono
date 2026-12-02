// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeFileEntryChanges } from "./fileEntryEvents";
import {
  applyEntryDeleted,
  applyEntryRenamed,
  openWorkspaceFile,
  renameFileSession,
  saveFileSession,
} from "./fileSessionFlows";
import { fileSessionKey, fileSessionStore } from "./state/fileSessionStore";

const mocks = vi.hoisted(() => ({
  writeFile: vi.fn(),
  renameEntry: vi.fn(),
  activeWorkspaceId: "w-active",
}));

vi.mock("@renderer/rpc", async () => {
  const { mockDaemonCalls } = await import("@renderer/rpc/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.write": mocks.writeFile,
    "file.move": mocks.renameEntry,
  });
});

vi.mock("@renderer/domains/workspace", () => ({
  workspaceSelectionStore: { getState: () => ({ activeWorkspaceId: mocks.activeWorkspaceId }) },
}));

const initial = fileSessionStore.getState();
const sessions = () => fileSessionStore.getState().sessions;

beforeEach(() => {
  mocks.activeWorkspaceId = "w-active";
});

afterEach(() => {
  fileSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

describe("openWorkspaceFile", () => {
  it.each([
    ["src/a.ts", "file", undefined],
    ["README.md", "file", undefined],
    ["notes.excalidraw", "file", undefined],
    ["data/main.sqlite", "file", "type"],
    ["img/logo.png", "media", undefined],
    ["clips/demo.mp4", "media", undefined],
    ["sound/theme.mp3", "media", undefined],
  ])("sorts %s into the %s view (unsupported: %s)", (path, view, unsupported) => {
    const key = openWorkspaceFile({ workspaceId: "w1", path });

    expect(key).toBe(fileSessionKey("w1", path));
    expect(sessions()[key as string]).toMatchObject({ view, unsupported });
  });

  it("defaults to the selected workspace", () => {
    const key = openWorkspaceFile({ path: "a.ts" });

    expect(sessions()[key as string]?.workspaceId).toBe("w-active");
  });

  it("does nothing without a workspace or a path", () => {
    mocks.activeWorkspaceId = "";
    expect(openWorkspaceFile({ path: "a.ts" })).toBeNull();
    expect(openWorkspaceFile({ workspaceId: "w1", path: "  " })).toBeNull();
    expect(sessions()).toEqual({});
  });

  it("passes preview, content and the ignored flag to the session; media never takes content", () => {
    const file = openWorkspaceFile({ workspaceId: "w1", path: "a.ts", preview: true, content: "x", isIgnored: true });
    const media = openWorkspaceFile({ workspaceId: "w1", path: "a.png", content: "x" });

    expect(sessions()[file as string]).toMatchObject({ preview: true, content: "x", isLoaded: true, isIgnored: true });
    expect(sessions()[media as string]).toMatchObject({ preview: false, content: "" });
  });

  it("opens a png linked from a document as media, not as text", () => {
    const key = openWorkspaceFile({ workspaceId: "w1", path: "docs/diagram.png" });
    expect(sessions()[key as string]?.view).toBe("media");
  });
});

describe("saveFileSession", () => {
  it("writes the content and marks the session saved", async () => {
    const key = openWorkspaceFile({ workspaceId: "w1", path: "a.ts", content: "a" }) as string;
    fileSessionStore.getState().setContent(key, "b");
    mocks.writeFile.mockResolvedValueOnce(undefined);

    await saveFileSession(key, "b");

    expect(mocks.writeFile).toHaveBeenCalledWith({ workspaceId: "w1", path: "a.ts", content: "b" });
    expect(sessions()[key]).toMatchObject({ content: "b", savedContent: "b" });
  });

  it("keeps the session modified when the write fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const key = openWorkspaceFile({ workspaceId: "w1", path: "a.ts", content: "a" }) as string;
    mocks.writeFile.mockRejectedValueOnce(new Error("disk full"));

    await saveFileSession(key, "b");

    expect(sessions()[key]).toMatchObject({ content: "a", savedContent: "a" });
    expect(error).toHaveBeenCalled();
  });
});

describe("renameFileSession", () => {
  it("renames on disk first, then moves the session to the new path", async () => {
    const key = openWorkspaceFile({ workspaceId: "w1", path: "src/a.ts", content: "a" }) as string;
    mocks.renameEntry.mockResolvedValueOnce({ ok: true });

    await renameFileSession(key, "b.ts");

    expect(mocks.renameEntry).toHaveBeenCalledWith({
      workspaceId: "w1",
      fromPath: "src/a.ts",
      toPath: "src/b.ts",
    });
    expect(sessions()[key]).toBeUndefined();
    expect(sessions()[fileSessionKey("w1", "src/b.ts")]).toMatchObject({ path: "src/b.ts", replaces: key });
  });

  it("leaves the session where it is when the rename fails or changes nothing", async () => {
    const key = openWorkspaceFile({ workspaceId: "w1", path: "a.ts" }) as string;

    await renameFileSession(key, "a.ts");
    expect(mocks.renameEntry).not.toHaveBeenCalled();

    mocks.renameEntry.mockRejectedValueOnce(new Error("exists"));
    await expect(renameFileSession(key, "b.ts")).rejects.toThrow("exists");
    expect(sessions()[key]).toBeDefined();
  });
});

describe("applyEntryRenamed and applyEntryDeleted", () => {
  it("update the file sessions and tell the other Domains", () => {
    const seen: unknown[] = [];
    const stop = subscribeFileEntryChanges((change) => seen.push(change));
    fileSessionStore.getState().open({ workspaceId: "w1", path: "src/a.ts", view: "file", preview: false });
    fileSessionStore.getState().open({ workspaceId: "w1", path: "keep.ts", view: "file", preview: false });

    applyEntryRenamed("w1", "src", "lib");
    expect(Object.keys(sessions()).sort()).toEqual([fileSessionKey("w1", "keep.ts"), fileSessionKey("w1", "lib/a.ts")]);

    applyEntryDeleted("w1", "lib", true);
    expect(Object.keys(sessions())).toEqual([fileSessionKey("w1", "keep.ts")]);
    stop();

    expect(seen).toEqual([
      { kind: "renamed", workspaceId: "w1", fromPath: "src", toPath: "lib" },
      { kind: "deleted", workspaceId: "w1", path: "lib", isDirectory: true },
    ]);
  });
});
