import { afterEach, describe, expect, it } from "vitest";
import { type OpenDiffSessionInput, diffSessionKey, diffSessionStore } from "./diffSessionStore";

const initial = diffSessionStore.getState();
const sessions = () => diffSessionStore.getState().sessions;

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
  diffSessionStore.setState(initial, true);
});

describe("diffSessionStore", () => {
  describe("open", () => {
    it("creates a session keyed by workspace and path with its content, source and files", () => {
      const files = [
        { path: "a.ts", oldContent: "", newContent: "x", changeKind: "added" as const, additions: 1, deletions: 0 },
      ];
      const key = open("src/a.ts", { source: { kind: "commit", commitHash: "abc" }, files });

      expect(key).toBe("diff:w1:src/a.ts");
      expect(key).toBe(diffSessionKey("w1", "src/a.ts"));
      expect(sessions()[key]).toMatchObject({
        workspaceId: "w1",
        path: "src/a.ts",
        source: { kind: "commit", commitHash: "abc" },
        oldContent: "old",
        newContent: "new",
        files,
        isPreview: false,
        shouldSelect: true,
      });
    });

    it("keeps one session per path in a workspace, whatever the source", () => {
      open("a.ts", { source: { kind: "commit", commitHash: "abc" } });
      open("a.ts", { workspaceId: "w2" });
      const key = open("a.ts", { source: { kind: "branch", targetBranch: "main" }, newContent: "newer" });

      expect(Object.keys(sessions())).toHaveLength(2);
      expect(sessions()[key]).toMatchObject({
        source: { kind: "branch", targetBranch: "main" },
        newContent: "newer",
      });
    });

    it("asks to reveal an existing session again and never turns a real tab back into a preview", () => {
      const key = open("a.ts");
      diffSessionStore.getState().update(key, { shouldSelect: false });

      open("a.ts", { isPreview: true });

      expect(sessions()[key]).toMatchObject({ shouldSelect: true, isPreview: false });
    });

    it("a new preview replaces the workspace's preview and names it", () => {
      const first = open("a.ts", { isPreview: true });
      const kept = open("kept.ts", { workspaceId: "w2", isPreview: true });

      const second = open("b.ts", { isPreview: true });

      expect(Object.keys(sessions()).sort()).toEqual([kept, second].sort());
      expect(sessions()[second]).toMatchObject({ isPreview: true, replaces: first });
    });

    it("does not replace a session that is not a preview", () => {
      const real = open("a.ts");

      const preview = open("b.ts", { isPreview: true });

      expect(Object.keys(sessions()).sort()).toEqual([real, preview].sort());
      expect(sessions()[preview]?.replaces).toBeUndefined();
    });
  });

  it("takes refreshed content and promotes a preview", () => {
    const key = open("a.ts", { isPreview: true });

    diffSessionStore.getState().setContent(key, { oldContent: "o2", newContent: "n2" });
    diffSessionStore.getState().promote(key);

    expect(sessions()[key]).toMatchObject({ oldContent: "o2", newContent: "n2", isPreview: false });
  });

  describe("followEntry", () => {
    it("re-keys the session of a renamed file in place of the old one", () => {
      const old = open("src/a.ts", { isPreview: true });

      diffSessionStore
        .getState()
        .followEntry({ kind: "renamed", workspaceId: "w1", fromPath: "src/a.ts", toPath: "src/b.ts" });

      const next = diffSessionKey("w1", "src/b.ts");
      expect(Object.keys(sessions())).toEqual([next]);
      expect(sessions()[next]).toMatchObject({
        path: "src/b.ts",
        replaces: old,
        shouldSelect: false,
        isPreview: true,
        newContent: "new",
      });
    });

    it("follows a renamed directory for every session under it, in that workspace only", () => {
      open("src/a.ts");
      open("src/deep/b.ts");
      open("srcother/c.ts");
      open("src/a.ts", { workspaceId: "w2" });

      diffSessionStore.getState().followEntry({ kind: "renamed", workspaceId: "w1", fromPath: "src", toPath: "lib" });

      expect(Object.keys(sessions()).sort()).toEqual(
        [
          diffSessionKey("w1", "lib/a.ts"),
          diffSessionKey("w1", "lib/deep/b.ts"),
          diffSessionKey("w1", "srcother/c.ts"),
          diffSessionKey("w2", "src/a.ts"),
        ].sort(),
      );
    });

    it("leaves commit diffs and multi-file diffs as they are, and closes neither", () => {
      const commit = open("src/a.ts", { source: { kind: "commit", commitHash: "abc" } });
      const multi = open("src/2 files changed", {
        files: [{ path: "a.ts", oldContent: "", newContent: "", changeKind: "added", additions: 0, deletions: 0 }],
      });

      diffSessionStore.getState().followEntry({ kind: "renamed", workspaceId: "w1", fromPath: "src", toPath: "lib" });
      diffSessionStore.getState().followEntry({ kind: "deleted", workspaceId: "w1", path: "src" });

      expect(Object.keys(sessions()).sort()).toEqual([commit, multi].sort());
    });

    it("moves a branch diff", () => {
      open("a.ts", { source: { kind: "branch", targetBranch: "main" } });

      diffSessionStore.getState().followEntry({ kind: "renamed", workspaceId: "w1", fromPath: "a.ts", toPath: "b.ts" });

      expect(Object.keys(sessions())).toEqual([diffSessionKey("w1", "b.ts")]);
    });

    it("ignores an empty or unchanged rename", () => {
      const key = open("a.ts");

      diffSessionStore.getState().followEntry({ kind: "renamed", workspaceId: "w1", fromPath: "a.ts", toPath: "a.ts" });
      diffSessionStore.getState().followEntry({ kind: "renamed", workspaceId: "w1", fromPath: "", toPath: "b.ts" });

      expect(Object.keys(sessions())).toEqual([key]);
    });
  });

  it("removes the sessions that match", () => {
    open("a.ts");
    const kept = open("a.ts", { workspaceId: "w2" });

    diffSessionStore.getState().removeWhere((session) => session.workspaceId === "w1");

    expect(Object.keys(sessions())).toEqual([kept]);
  });
});
