// @vitest-environment jsdom

import { applyEntryDeleted, applyEntryRenamed } from "@renderer/domains/files";
import { sessionStore } from "@renderer/domains/session";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type OpenDiffSessionInput, diffSessionKey, diffSessionStore } from "../state/diffSessionStore";
import { startDiffSessionSync } from "./diffSessionSync";

type Topic = "workspace.files.changed" | "git.changed";
type Payload = { workspaceId: string; changedRelativePaths?: string[] };

const mocks = vi.hoisted(() => ({
  readDiff: vi.fn(),
  readCommitDiff: vi.fn(),
  readBranchComparisonDiff: vi.fn(),
  listeners: new Map<string, Set<(payload: unknown) => void>>(),
  statusListener: undefined as undefined | ((status: string) => void),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return {
    daemonClient: {
      ...mockDaemonCalls({
        "file.diff": mocks.readDiff,
        "git.commitDiff": mocks.readCommitDiff,
        "git.branchDiff": mocks.readBranchComparisonDiff,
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

const initial = diffSessionStore.getState();
const emit = (topic: Topic, payload: Payload) => {
  for (const listener of mocks.listeners.get(topic) ?? []) listener(payload);
};

const flush = () => vi.advanceTimersByTimeAsync(0);
const open = (path: string, overrides: Partial<OpenDiffSessionInput> = {}) =>
  diffSessionStore.getState().open({
    workspaceId: "w1",
    path,
    source: { kind: "workspace" },
    oldContent: "old",
    newContent: "new",
    preview: false,
    ...overrides,
  });
const session = (path: string, workspaceId = "w1") =>
  diffSessionStore.getState().sessions[diffSessionKey(workspaceId, path)];

describe("diffSessionSync", () => {
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks.readDiff.mockImplementation(async ({ path }: { path: string }) => ({
      oldContent: `head:${path}`,
      newContent: `disk:${path}`,
    }));
    mocks.readCommitDiff.mockImplementation(async ({ commitHash }: { commitHash: string }) => ({
      oldContent: `before:${commitHash}`,
      newContent: `after:${commitHash}`,
    }));
    mocks.readBranchComparisonDiff.mockImplementation(async ({ targetBranch }: { targetBranch: string }) => ({
      oldContent: `base:${targetBranch}`,
      newContent: "tip",
    }));
    stop = startDiffSessionSync();
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
    diffSessionStore.setState(initial, true);
    mocks.listeners.clear();
    vi.clearAllMocks();
  });

  it("keeps the content when a read fails", async () => {
    open("a.ts");
    mocks.readDiff.mockRejectedValueOnce(new Error("offline"));
    emit("git.changed", { workspaceId: "w1" });
    await flush();

    expect(session("a.ts")).toMatchObject({ oldContent: "old", newContent: "new" });
  });

  it("reads a diff from the source it was opened with", async () => {
    open("b.ts", { source: { kind: "commit", commitHash: "abc" } });
    open("c.ts", { source: { kind: "branch", targetBranch: "main" } });
    emit("git.changed", { workspaceId: "w1" });
    await flush();

    expect(session("b.ts")).toMatchObject({ oldContent: "before:abc", newContent: "after:abc" });
    expect(session("c.ts")).toMatchObject({ oldContent: "base:main", newContent: "tip" });
  });

  it("keeps a multi-file diff as opened: its label is not a path", async () => {
    open("2 files changed", {
      files: [{ path: "a.ts", oldContent: "", newContent: "", changeKind: "added", additions: 0, deletions: 0 }],
    });
    await flush();
    emit("git.changed", { workspaceId: "w1" });
    await flush();

    expect(mocks.readDiff).not.toHaveBeenCalled();
    expect(session("2 files changed")).toMatchObject({ oldContent: "old", newContent: "new" });
  });

  describe("daemon events", () => {
    beforeEach(async () => {
      open("src/changed.ts");
      open("src/other.ts");
      open("src/changed.ts", { workspaceId: "w2" });
      await flush();
      mocks.readDiff.mockClear();
    });

    it("re-reads only the diffs of that workspace whose path changed", async () => {
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      await flush();

      expect(mocks.readDiff).toHaveBeenCalledTimes(1);
      expect(mocks.readDiff).toHaveBeenCalledWith({ workspaceId: "w1", path: "src/changed.ts" });
    });

    it("re-reads diffs under a changed directory and everything when no paths are given", async () => {
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src"] });
      await flush();
      expect(mocks.readDiff).toHaveBeenCalledTimes(2);

      mocks.readDiff.mockClear();
      emit("workspace.files.changed", { workspaceId: "w1" });
      await flush();
      expect(mocks.readDiff).toHaveBeenCalledTimes(2);
    });

    it("re-reads every diff of the workspace on a git change, whatever the path", async () => {
      emit("git.changed", { workspaceId: "w1" });
      await flush();

      expect(mocks.readDiff).toHaveBeenCalledTimes(2);
      expect(mocks.readDiff).not.toHaveBeenCalledWith({ workspaceId: "w2", path: "src/changed.ts" });
    });

    it("re-reads every diff after the daemon reconnects, but not after a first connection", async () => {
      mocks.statusListener?.("connected");
      await flush();
      expect(mocks.readDiff).not.toHaveBeenCalled();

      mocks.statusListener?.("disconnected");
      mocks.statusListener?.("connected");
      await flush();
      expect(mocks.readDiff).toHaveBeenCalledTimes(3);
    });

    it("runs a request that arrives mid-read once more afterwards", async () => {
      let release: (() => void) | undefined;
      mocks.readDiff.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ oldContent: "o1", newContent: "n1" });
          }),
      );
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      emit("workspace.files.changed", { workspaceId: "w1", changedRelativePaths: ["src/changed.ts"] });
      await flush();
      expect(mocks.readDiff).toHaveBeenCalledTimes(1);

      release?.();
      await flush();

      expect(mocks.readDiff).toHaveBeenCalledTimes(2);
      expect(session("src/changed.ts")?.newContent).toBe("disk:src/changed.ts");
    });

    it("stops after teardown", async () => {
      stop();
      emit("git.changed", { workspaceId: "w1" });
      await flush();

      expect(mocks.readDiff).not.toHaveBeenCalled();
    });
  });
});

const keys = () => Object.keys(diffSessionStore.getState().sessions).sort();

describe("diffSessionSync of file tree entries", () => {
  let stop: () => void;

  beforeEach(() => {
    for (const [workspaceId, path] of [
      ["w1", "src/a.ts"],
      ["w1", "keep.ts"],
      ["w2", "src/a.ts"],
    ] as const) {
      diffSessionStore.getState().open({
        workspaceId,
        path,
        source: { kind: "workspace" },
        oldContent: "",
        newContent: "",
        preview: false,
      });
    }
    stop = startDiffSessionSync();
  });

  afterEach(() => {
    stop();
    diffSessionStore.setState(initial, true);
  });

  it("re-keys the diffs of a renamed entry, in its workspace only", () => {
    applyEntryRenamed("w1", "src", "lib");

    expect(keys()).toEqual(
      [diffSessionKey("w1", "keep.ts"), diffSessionKey("w1", "lib/a.ts"), diffSessionKey("w2", "src/a.ts")].sort(),
    );
    expect(diffSessionStore.getState().sessions[diffSessionKey("w1", "lib/a.ts")]?.replaces).toBe(
      diffSessionKey("w1", "src/a.ts"),
    );
  });

  it("closes the diffs of a deleted entry, in its workspace only", () => {
    applyEntryDeleted("w1", "src", true);

    expect(keys()).toEqual([diffSessionKey("w1", "keep.ts"), diffSessionKey("w2", "src/a.ts")].sort());
  });

  it("closes only the diff of a deleted file, not those of a directory named like it", () => {
    applyEntryDeleted("w1", "keep.ts", false);
    applyEntryDeleted("w1", "src", false);

    expect(keys()).toEqual([diffSessionKey("w1", "src/a.ts"), diffSessionKey("w2", "src/a.ts")].sort());
  });

  it("stops following the file tree after teardown", () => {
    stop();
    applyEntryDeleted("w1", "src", true);

    expect(keys()).toHaveLength(3);
  });
});

const initialAuthState = sessionStore.getState();

function workspace(id: string): WorkspaceRecord {
  return buildWorkspace({
    id,
    name: id,
    projectId: `repo-${id}`,
    sourceBranch: "main",
    branch: "main",
  });
}

const workspaceIds = () =>
  [...new Set(Object.values(diffSessionStore.getState().sessions).map((s) => s.workspaceId))].sort();

describe("diffSessionSync of workspaces", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    for (const [workspaceId, path] of [
      ["w1", "a.ts"],
      ["w1", "b.ts"],
      ["w2", "a.ts"],
    ] as const) {
      diffSessionStore.getState().open({
        workspaceId,
        path,
        source: { kind: "workspace" },
        oldContent: "",
        newContent: "",
        preview: false,
      });
    }
    stop = startDiffSessionSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    diffSessionStore.setState(initial, true);
    sessionStore.setState(initialAuthState, true);
    seedWorkspaces([]);
  });

  it("drops the diff sessions of a workspace that leaves the list within the same scope", () => {
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1"]);
    seedWorkspaces([]);
    expect(workspaceIds()).toEqual([]);
  });

  it("keeps sessions when the list only grows", () => {
    seedWorkspaces([workspace("w1"), workspace("w2"), workspace("w3")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("keeps sessions when another scope shows a different list", () => {
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    seedWorkspaces([workspace("w9")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("stops following the list after teardown", () => {
    stop();
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });
});
