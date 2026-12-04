// @vitest-environment jsdom

import { toastStore } from "@renderer/toast/toastStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { diffSessionKey, diffSessionStore } from "../../state/diffSessionStore";
import { openDiff, openFilesDiff } from "./openDiff";

const daemon = vi.hoisted(() => ({ workspace: vi.fn(), commit: vi.fn(), branch: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.diff": daemon.workspace,
    "git.commitDiff": daemon.commit,
    "git.branchDiff": daemon.branch,
  });
});

const initial = diffSessionStore.getState();
const session = (path: string) => diffSessionStore.getState().sessions[diffSessionKey("w1", path)];
const BRANCH = { kind: "branch", targetBranch: "origin/main" } as const;
const WORKSPACE = { kind: "workspace" } as const;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  daemon.workspace.mockResolvedValue({ oldContent: "head", newContent: "disk" });
  daemon.commit.mockResolvedValue({ oldContent: "before", newContent: "after" });
  daemon.branch.mockResolvedValue({ oldContent: "base", newContent: "tip" });
});

afterEach(() => {
  diffSessionStore.setState(initial, true);
  toastStore.setState({ queue: [] });
  vi.resetAllMocks();
});

describe("openDiff", () => {
  it.each([
    [WORKSPACE, "head", "disk"],
    [{ kind: "commit", commitHash: "abc" } as const, "before", "after"],
    [BRANCH, "base", "tip"],
  ])("opens a preview read from %j", async (source, oldContent, newContent) => {
    await openDiff({ workspaceId: "w1", path: "src\\a.ts", source });

    expect(session("src/a.ts")).toMatchObject({ source, oldContent, newContent, isPreview: true });
  });

  it.each([
    ["is the same on both sides", () => daemon.branch.mockResolvedValue({ oldContent: "x", newContent: "x" })],
    ["cannot be read", () => daemon.branch.mockRejectedValue(new Error("no branch"))],
  ])("shows the working tree change when the branch diff %s", async (_name, arrange) => {
    arrange();
    await openDiff({ workspaceId: "w1", path: "a.ts", source: BRANCH });

    expect(session("a.ts")).toMatchObject({ oldContent: "head", newContent: "disk" });
  });

  it("takes the new source when the diff is open already", async () => {
    await openDiff({ workspaceId: "w1", path: "a.ts", source: BRANCH });
    await openDiff({ workspaceId: "w1", path: "a.ts", source: WORKSPACE });

    expect(session("a.ts")).toMatchObject({ source: WORKSPACE, newContent: "disk" });
  });

  it("opens nothing and tells when the diff cannot be read", async () => {
    daemon.workspace.mockRejectedValue(new Error("offline"));
    await openDiff({ workspaceId: "w1", path: "a.ts", source: WORKSPACE });

    expect(session("a.ts")).toBeUndefined();
    expect(toastStore.getState().queue).toMatchObject([{ severity: "error", message: "offline" }]);
  });
});

describe("openFilesDiff", () => {
  const file = (path: string) => ({ path, kind: "untracked", additions: 1, deletions: 0 }) as const;

  it("opens the files that can be read in one preview", async () => {
    daemon.workspace.mockImplementation(async ({ path }) => {
      if (path === "bad.ts") throw new Error("offline");
      return { oldContent: "", newContent: path };
    });
    await openFilesDiff({
      workspaceId: "w1",
      files: [file("a.ts"), file("bad.ts"), file("dir/"), file("b.ts")],
      source: WORKSPACE,
    });

    expect(session("2 files changed")).toMatchObject({
      newContent: "a.ts",
      isPreview: true,
      files: [
        { path: "a.ts", changeKind: "added" },
        { path: "b.ts", changeKind: "added" },
      ],
    });
    expect(toastStore.getState().queue).toHaveLength(1);
  });
});
