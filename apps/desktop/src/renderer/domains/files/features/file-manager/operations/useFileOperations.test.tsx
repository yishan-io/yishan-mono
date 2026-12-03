// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FileEntryChange, subscribeFileEntryChanges } from "../../../mutations/entryChanges";
import { fileSessionKey, fileSessionStore } from "../../../state/fileSessionStore";
import { startFileSessionSync } from "../../../subscriptions/fileSessionSync";
import { useFileOperations } from "./useFileOperations";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  move: vi.fn(),
  remove: vi.fn(),
  write: vi.fn(),
  copy: vi.fn(),
  listing: {
    selectedWorkspaceId: "w1",
    selectedWorkspaceWorktreePath: "/work",
    repoEntries: [{ path: "src/ignored.log", isIgnored: true }],
    repoFiles: [],
    ignoredRepoPaths: [],
    refresh: vi.fn(async () => undefined),
    ensurePathLoaded: vi.fn(),
    isCurrentListing: () => true,
  },
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.read": mocks.read,
    "file.move": mocks.move,
    "file.delete": mocks.remove,
    "file.write": mocks.write,
  });
});
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({ files: { copy: mocks.copy } }),
}));
vi.mock("./useListing", () => ({ useListing: () => mocks.listing }));

const initial = fileSessionStore.getState();
const open = (path: string, view: "file" | "media" = "file", workspaceId = "w1") =>
  fileSessionStore
    .getState()
    .open({ workspaceId, path, view, isPreview: false, content: view === "file" ? "x" : undefined });
const paths = () =>
  Object.values(fileSessionStore.getState().sessions)
    .map((session) => `${session.workspaceId}:${session.path}`)
    .sort();

const entryChanges: FileEntryChange[] = [];
let stops: Array<() => void>;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.read.mockResolvedValue({ content: "x" });
  for (const mock of [mocks.move, mocks.remove, mocks.write]) mock.mockResolvedValue(undefined);
  stops = [startFileSessionSync(), subscribeFileEntryChanges((change) => entryChanges.push(change))];
});

afterEach(() => {
  for (const stop of stops) stop();
  entryChanges.length = 0;
  fileSessionStore.setState(initial, true);
  vi.resetAllMocks();
  mocks.listing.refresh.mockResolvedValue(undefined);
});

const setup = () => renderHook(useFileOperations).result;

describe("useFileOperations", () => {
  it("opens a clicked file as a preview session with its ignored flag and selects it in the tree", () => {
    const result = setup();

    act(() => result.current.openWorkspaceFile("src/ignored.log", { temporary: true }));

    expect(fileSessionStore.getState().sessions[fileSessionKey("w1", "src/ignored.log")]).toMatchObject({
      view: "file",
      isPreview: true,
      isIgnored: true,
    });
    expect(result.current.selectionRequest).toMatchObject({ path: "src/ignored.log", focus: false });
  });

  it("creates a file as an open, empty, permanent session", async () => {
    const result = setup();

    await act(() => result.current.onCreateFile("new.ts"));

    expect(fileSessionStore.getState().sessions[fileSessionKey("w1", "new.ts")]).toMatchObject({
      content: "",
      isLoaded: true,
      isPreview: false,
    });
    expect(result.current.canUndo).toBe(true);
  });

  it("shows why a file could not be created", async () => {
    mocks.write.mockRejectedValue(new Error('"a.ts" already exists'));
    const result = setup();

    await act(() => result.current.onCreateFile("a.ts"));

    expect(result.current.error).toBe('"a.ts" already exists');
    expect(result.current.canUndo).toBe(false);
    expect(paths()).toEqual([]);
  });

  it("renames the sessions under a renamed entry and tells the other Domains", async () => {
    open("src/a.ts");
    open("src/logo.png", "media");
    open("other.ts");
    const result = setup();

    await act(() => result.current.onRenameEntry("src", "lib"));

    expect(paths()).toEqual(["w1:lib/a.ts", "w1:lib/logo.png", "w1:other.ts"]);
    expect(entryChanges).toEqual([{ kind: "renamed", workspaceId: "w1", fromPath: "src", toPath: "lib" }]);
  });

  it("moves the sessions of moved entries, and back when the move is undone", async () => {
    open("src/a.ts");
    open("b.ts");
    const result = setup();

    await act(() => result.current.onMoveEntries(["src", "src/a.ts", "b.ts"], "dest"));
    expect(paths()).toEqual(["w1:dest/b.ts", "w1:dest/src/a.ts"]);
    expect(mocks.move).toHaveBeenCalledTimes(2);

    await act(() => result.current.onUndo());
    expect(paths()).toEqual(["w1:b.ts", "w1:src/a.ts"]);
    expect(result.current.canUndo).toBe(false);
  });

  it("leaves entries that already are in the directory they are moved to", async () => {
    const result = setup();

    await act(() => result.current.onMoveEntries(["src/a.ts"], "src"));

    expect(mocks.move).not.toHaveBeenCalled();
    expect(result.current.canUndo).toBe(false);
  });

  it("can undo the part of a move that succeeded", async () => {
    mocks.move.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
    const result = setup();

    await act(() => result.current.onMoveEntries(["a.ts", "b.ts"], "dest"));
    expect(result.current.error).toBe("denied");

    await act(() => result.current.onUndo());
    expect(mocks.move).toHaveBeenLastCalledWith({ workspaceId: "w1", fromPath: "dest/a.ts", toPath: "a.ts" });
  });

  it("selects a dropped file under the name it got", async () => {
    mocks.copy.mockResolvedValue({ ok: true, copiedPaths: ["/work/src/a-1.ts"] });
    const result = setup();

    await act(() => result.current.onDropExternalEntries(["/tmp/a.ts"], "src"));

    expect(mocks.copy).toHaveBeenCalledWith({ sourcePaths: ["/tmp/a.ts"], destinationDirectory: "/work/src" });
    expect(result.current.selectionRequest).toMatchObject({ path: "src/a-1.ts", focus: true });
  });

  it("closes the sessions of deleted entries and tells the other Domains", async () => {
    open("src/a.ts");
    open("src/logo.png", "media");
    open("keep.ts");
    open("src/a.ts", "file", "w2");
    const result = setup();

    await act(() => result.current.onDeleteEntries(["src", "src/a.ts"]));

    expect(paths()).toEqual(["w1:keep.ts", "w2:src/a.ts"]);
    expect(entryChanges).toEqual([{ kind: "deleted", workspaceId: "w1", path: "src" }]);
  });

  it("deletes what it can and shows the failure", async () => {
    open("a.ts");
    open("b.ts");
    mocks.remove.mockRejectedValueOnce(new Error("denied"));
    const result = setup();

    await act(() => result.current.onDeleteEntries(["a.ts", "b.ts"]));

    expect(paths()).toEqual(["w1:a.ts"]);
    expect(result.current.error).toBe("denied");
    expect(result.current.canUndo).toBe(true);
  });

  it("does not offer to restore a file that is not text", async () => {
    mocks.read.mockResolvedValue({ content: "�PNG" });
    const result = setup();

    await act(() => result.current.onDeleteEntries(["a.png"]));

    expect(result.current.canUndo).toBe(false);
  });
});
