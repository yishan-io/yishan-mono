// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileSessionKey, fileSessionStore } from "../state/fileSessionStore";
import { startFileSessionRefresh } from "./fileSessionRefresh";

type Topic = "workspace.files.changed" | "git.changed";
type Payload = { workspaceId: string; changedRelativePaths?: string[] };

const mocks = vi.hoisted(() => ({
  readFile: vi.fn(),
  listeners: new Map<string, Set<(payload: unknown) => void>>(),
  statusListener: undefined as undefined | ((status: string) => void),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return {
    daemonClient: {
      ...mockDaemonCalls({
        "file.read": mocks.readFile,
      }).daemonClient,
      subscribeConnectionStatus: (listener: (status: string) => void) => {
        mocks.statusListener = listener;
        return () => {
          mocks.statusListener = undefined;
        };
      },
    },
  };
});
vi.mock("@renderer/transport/daemon/events", () => ({
  subscribeDaemonEvent: (topic: string, listener: (payload: unknown) => void) => {
    const set = mocks.listeners.get(topic) ?? new Set();
    set.add(listener);
    mocks.listeners.set(topic, set);
    return () => set.delete(listener);
  },
}));

const initial = fileSessionStore.getState();
const emit = (topic: Topic, payload: Payload) => {
  for (const listener of mocks.listeners.get(topic) ?? []) listener(payload);
};

const flush = () => vi.advanceTimersByTimeAsync(0);
const open = (path: string, workspaceId = "w1", content?: string) =>
  fileSessionStore.getState().open({ workspaceId, path, view: "file", isPreview: false, content });
const session = (path: string, workspaceId = "w1") =>
  fileSessionStore.getState().sessions[fileSessionKey(workspaceId, path)];

describe("fileSessionRefresh", () => {
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks.readFile.mockImplementation(async ({ path }: { path: string }) => ({
      content: `disk:${path}`,
    }));
    stop = startFileSessionRefresh();
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
    fileSessionStore.setState(initial, true);
    mocks.listeners.clear();
    vi.clearAllMocks();
  });

  describe("loading a new session", () => {
    it("reads the content of a session without content", async () => {
      open("a.ts");
      await flush();

      expect(mocks.readFile).toHaveBeenCalledWith({ workspaceId: "w1", path: "a.ts" });
      expect(session("a.ts")).toMatchObject({ content: "disk:a.ts", savedContent: "disk:a.ts", isLoaded: true });
    });

    it("does not read a session that came with content, media, or an unsupported type", async () => {
      open("seeded.ts", "w1", "seed");
      fileSessionStore.getState().open({ workspaceId: "w1", path: "a.png", view: "media", isPreview: false });
      fileSessionStore
        .getState()
        .open({ workspaceId: "w1", path: "a.sqlite", view: "file", isPreview: false, unsupported: "type" });
      await flush();

      expect(mocks.readFile).not.toHaveBeenCalled();
    });

    it("marks a file that does not exist deleted", async () => {
      mocks.readFile.mockRejectedValueOnce(new Error("no such file or directory"));
      open("gone.ts");
      await flush();

      expect(session("gone.ts")).toMatchObject({ isDeleted: true, isLoaded: true });
    });

    it("turns a file over the size limit into an unsupported session without keeping its content", async () => {
      mocks.readFile.mockResolvedValueOnce({ content: "a".repeat(2 * 1024 * 1024 + 1) });
      open("big.log");
      await flush();

      expect(session("big.log")).toMatchObject({ unsupported: "size", content: "" });
    });

    it("loads a session that existed before it started", async () => {
      stop();
      mocks.readFile.mockClear();
      open("early.ts");
      stop = startFileSessionRefresh();
      await flush();

      expect(session("early.ts")?.content).toBe("disk:early.ts");
    });

    it("leaves a failed read for the next file event", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
      mocks.readFile.mockRejectedValueOnce(new Error("daemon offline"));
      open("a.ts");
      await flush();
      expect(session("a.ts")?.isLoaded).toBe(false);
      expect(error).toHaveBeenCalled();

      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["a.ts"] });
      await flush();
      expect(session("a.ts")?.content).toBe("disk:a.ts");
    });
  });

  describe("file events", () => {
    beforeEach(async () => {
      open("src/changed.ts", "w1", "old");
      open("src/other.ts", "w1", "old");
      open("src/changed.ts", "w2", "old");
      fileSessionStore.getState().open({ workspaceId: "w1", path: "a.png", view: "media", isPreview: false });
      await flush();
    });

    it("re-reads only the sessions of that workspace whose path changed", async () => {
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      await flush();

      expect(mocks.readFile).toHaveBeenCalledTimes(1);
      expect(session("src/changed.ts")?.content).toBe("disk:src/changed.ts");
      expect(session("src/other.ts")?.content).toBe("old");
      expect(session("src/changed.ts", "w2")?.content).toBe("old");
    });

    it("re-reads sessions under a changed directory and treats a change without paths as everything", async () => {
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src"] });
      await flush();
      expect(mocks.readFile).toHaveBeenCalledTimes(2);

      mocks.readFile.mockClear();
      emit("workspace.files.changed", { workspaceId: "w1" });
      await flush();
      expect(mocks.readFile).toHaveBeenCalledTimes(2);
    });

    it("re-reads every session of the workspace on a git change", async () => {
      emit("git.changed", { workspaceId: "w1" });
      await flush();

      expect(mocks.readFile).toHaveBeenCalledTimes(2);
    });

    it("keeps unsaved edits and marks a removed file deleted otherwise", async () => {
      fileSessionStore.getState().setContent(fileSessionKey("w1", "src/changed.ts"), "edited");
      mocks.readFile.mockRejectedValue(new Error("no such file"));

      emit("git.changed", { workspaceId: "w1" });
      await flush();

      expect(session("src/changed.ts")).toMatchObject({ content: "edited", isDeleted: false });
      expect(session("src/other.ts")).toMatchObject({ content: "", isDeleted: true });
    });

    it("runs a request that arrives during a read once more afterwards", async () => {
      let release: (() => void) | undefined;
      mocks.readFile.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ content: "first" });
          }),
      );
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      await flush();
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      expect(mocks.readFile).toHaveBeenCalledTimes(1);

      release?.();
      await flush();

      expect(mocks.readFile).toHaveBeenCalledTimes(2);
    });
  });

  describe("daemon connection", () => {
    it("re-reads every session after a reconnect, but not on a connect without a disconnect", async () => {
      open("a.ts", "w1", "old");
      open("b.ts", "w2", "old");
      await flush();

      mocks.statusListener?.("connected");
      await flush();
      expect(mocks.readFile).not.toHaveBeenCalled();

      mocks.statusListener?.("disconnected");
      mocks.statusListener?.("connected");
      await flush();
      expect(mocks.readFile).toHaveBeenCalledTimes(2);

      mocks.statusListener?.("connected");
      await flush();
      expect(mocks.readFile).toHaveBeenCalledTimes(2);
    });
  });

  it("stops listening after teardown", async () => {
    stop();
    open("a.ts", "w1", "old");
    emit("git.changed", { workspaceId: "w1" });
    await flush();

    expect(mocks.readFile).not.toHaveBeenCalled();
    expect(mocks.statusListener).toBeUndefined();
  });
});
