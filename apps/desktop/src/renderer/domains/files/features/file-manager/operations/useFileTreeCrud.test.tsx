// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { type FileEntryChange, subscribeFileEntryChanges } from "../../../fileEntryEvents";
import { fileSessionKey, fileSessionStore } from "../../../state/fileSessionStore";
import { useFileTreeCrud } from "./useFileTreeCrud";

const mocks = vi.hoisted(() => ({
  readFile: vi.fn(),
  renameEntry: vi.fn(),
  deleteEntry: vi.fn(),
  writeFile: vi.fn(),
}));

vi.mock("@renderer/rpc", async () => {
  const { mockDaemonCalls } = await import("@renderer/rpc/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.read": mocks.readFile,
    "file.move": mocks.renameEntry,
    "file.delete": mocks.deleteEntry,
    "file.write": mocks.writeFile,
  });
});

const initial = fileSessionStore.getState();
const open = (path: string, view: "file" | "media" = "file", workspaceId = "w1") =>
  fileSessionStore
    .getState()
    .open({ workspaceId, path, view, preview: false, content: view === "file" ? "x" : undefined });
const entryChanges: FileEntryChange[] = [];
const stopListening = subscribeFileEntryChanges((change) => entryChanges.push(change));
const keys = () => Object.keys(fileSessionStore.getState().sessions).sort();

function setup(overrides: { repoFiles?: string[] } = {}) {
  const input = {
    selectedWorkspaceWorktreePath: "/work",
    selectedWorkspaceId: "w1",
    repoFiles: overrides.repoFiles ?? [],
    repoEntries: [{ path: "src/ignored.log", isIgnored: true }] as never,
    loadAllRepoFiles: vi.fn(async () => []),
    pushUndoAction: vi.fn(),
    requestFileTreeSelection: vi.fn(),
  };
  const hook = renderHook(() => useFileTreeCrud(input));
  return { input, result: hook.result };
}

afterEach(() => {
  entryChanges.length = 0;
  fileSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

describe("useFileTreeCrud file sessions", () => {
  it("opens a clicked file as a preview session with its ignored flag and selects it in the tree", () => {
    const { input, result } = setup();

    result.current.openWorkspaceFile("src/ignored.log", { temporary: true });
    result.current.openWorkspaceFile("img/logo.png");

    expect(fileSessionStore.getState().sessions[fileSessionKey("w1", "src/ignored.log")]).toMatchObject({
      view: "file",
      preview: true,
      isIgnored: true,
    });
    expect(fileSessionStore.getState().sessions[fileSessionKey("w1", "img/logo.png")]).toMatchObject({
      view: "media",
      preview: false,
    });
    expect(input.requestFileTreeSelection).toHaveBeenCalledWith("src/ignored.log", false);
  });

  it("creates a file as an open, empty, permanent session", async () => {
    mocks.writeFile.mockResolvedValue(undefined);
    const { input, result } = setup();

    await act(async () => {
      await result.current.onCreateFile("new.ts");
    });

    expect(fileSessionStore.getState().sessions[fileSessionKey("w1", "new.ts")]).toMatchObject({
      content: "",
      isLoaded: true,
      preview: false,
    });
    expect(input.pushUndoAction).toHaveBeenCalledWith({ kind: "create-file", path: "new.ts" });
  });

  it("renames the sessions under a renamed entry and tells the other Domains", async () => {
    open("src/a.ts");
    open("src/logo.png", "media");
    open("other.ts");
    mocks.renameEntry.mockResolvedValue({ ok: true });
    const { result } = setup();

    await act(async () => {
      await result.current.onRenameEntry("src", "lib");
    });

    expect(keys()).toEqual(
      [fileSessionKey("w1", "lib/a.ts"), fileSessionKey("w1", "lib/logo.png"), fileSessionKey("w1", "other.ts")].sort(),
    );
    expect(entryChanges).toEqual([{ kind: "renamed", workspaceId: "w1", fromPath: "src", toPath: "lib" }]);
  });

  it("keeps the sessions when the rename fails on disk", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    open("src/a.ts");
    mocks.renameEntry.mockRejectedValue(new Error("exists"));
    const { result } = setup();

    await act(async () => {
      await result.current.onRenameEntry("src/a.ts", "b.ts");
    });

    expect(keys()).toEqual([fileSessionKey("w1", "src/a.ts")]);
  });

  it("closes file and media sessions of a deleted file or directory and tells the other Domains", async () => {
    open("src/a.ts");
    open("src/logo.png", "media");
    open("keep.ts");
    open("src/a.ts", "file", "w2");
    mocks.readFile.mockResolvedValue({ content: "x" });
    mocks.deleteEntry.mockResolvedValue(undefined);
    const { result } = setup({ repoFiles: ["src/", "src/a.ts", "src/logo.png", "keep.ts"] });

    await act(async () => {
      await result.current.handleDeleteEntry("src");
    });

    expect(keys()).toEqual([fileSessionKey("w1", "keep.ts"), fileSessionKey("w2", "src/a.ts")].sort());
    expect(entryChanges).toEqual([{ kind: "deleted", workspaceId: "w1", path: "src", isDirectory: true }]);
  });

  it("keeps the sessions when the delete fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    open("a.ts");
    mocks.readFile.mockResolvedValue({ content: "x" });
    mocks.deleteEntry.mockRejectedValue(new Error("denied"));
    const { result } = setup({ repoFiles: ["a.ts"] });

    await act(async () => {
      await result.current.handleDeleteEntry("a.ts");
    });

    expect(keys()).toEqual([fileSessionKey("w1", "a.ts")]);
  });
});

afterAll(stopListening);
