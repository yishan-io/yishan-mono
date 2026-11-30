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
    preview: false,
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
        preview: false,
        reveal: true,
      });
    });

    it("keeps one session per path in a workspace, whatever the source", () => {
      open("a.ts", { source: { kind: "commit", commitHash: "abc" } });
      open("a.ts", { workspaceId: "w2" });
      const key = open("a.ts", { source: { kind: "branch", targetBranch: "main" }, newContent: "newer" });

      expect(Object.keys(sessions())).toHaveLength(2);
      // Reopening takes the new content but keeps the source the session was created with.
      expect(sessions()[key]).toMatchObject({ source: { kind: "commit", commitHash: "abc" }, newContent: "newer" });
    });

    it("asks to reveal an existing session again and never turns a real tab back into a preview", () => {
      const key = open("a.ts");
      diffSessionStore.getState().update(key, { reveal: false });

      open("a.ts", { preview: true });

      expect(sessions()[key]).toMatchObject({ reveal: true, preview: false });
    });

    it("a new preview replaces the workspace's preview and names it", () => {
      const first = open("a.ts", { preview: true });
      const kept = open("kept.ts", { workspaceId: "w2", preview: true });

      const second = open("b.ts", { preview: true });

      expect(Object.keys(sessions()).sort()).toEqual([kept, second].sort());
      expect(sessions()[second]).toMatchObject({ preview: true, replaces: first });
    });

    it("does not replace a session that is not a preview", () => {
      const real = open("a.ts");

      const preview = open("b.ts", { preview: true });

      expect(Object.keys(sessions()).sort()).toEqual([real, preview].sort());
      expect(sessions()[preview]?.replaces).toBeUndefined();
    });
  });

  it("takes refreshed content and promotes a preview", () => {
    const key = open("a.ts", { preview: true });

    diffSessionStore.getState().setContent(key, { oldContent: "o2", newContent: "n2" });
    diffSessionStore.getState().promote(key);

    expect(sessions()[key]).toMatchObject({ oldContent: "o2", newContent: "n2", preview: false });
  });

  describe("renamePath", () => {
    it("re-keys the session of a renamed file in place of the old one", () => {
      const old = open("src/a.ts", { preview: true });

      diffSessionStore.getState().renamePath("w1", "src/a.ts", "src/b.ts");

      const next = diffSessionKey("w1", "src/b.ts");
      expect(Object.keys(sessions())).toEqual([next]);
      expect(sessions()[next]).toMatchObject({
        path: "src/b.ts",
        replaces: old,
        reveal: false,
        preview: true,
        newContent: "new",
      });
    });

    it("follows a renamed directory for every session under it, in that workspace only", () => {
      open("src/a.ts");
      open("src/deep/b.ts");
      open("srcother/c.ts");
      open("src/a.ts", { workspaceId: "w2" });

      diffSessionStore.getState().renamePath("w1", "src", "lib");

      expect(Object.keys(sessions()).sort()).toEqual(
        [
          diffSessionKey("w1", "lib/a.ts"),
          diffSessionKey("w1", "lib/deep/b.ts"),
          diffSessionKey("w1", "srcother/c.ts"),
          diffSessionKey("w2", "src/a.ts"),
        ].sort(),
      );
    });

    it("ignores an empty or unchanged rename", () => {
      const key = open("a.ts");

      diffSessionStore.getState().renamePath("w1", "a.ts", "a.ts");
      diffSessionStore.getState().renamePath("w1", "", "b.ts");

      expect(Object.keys(sessions())).toEqual([key]);
    });
  });

  describe("removeUnderPath", () => {
    it("removes the session of a deleted file or the sessions under a deleted directory", () => {
      open("src/a.ts");
      open("src/deep/b.ts");
      open("src.ts");

      diffSessionStore.getState().removeUnderPath("w1", "src/a.ts", false);
      expect(Object.keys(sessions()).sort()).toEqual([
        diffSessionKey("w1", "src.ts"),
        diffSessionKey("w1", "src/deep/b.ts"),
      ]);

      diffSessionStore.getState().removeUnderPath("w1", "src/", true);
      expect(Object.keys(sessions())).toEqual([diffSessionKey("w1", "src.ts")]);
    });

    it("does not remove a directory's files when the deleted entry is a file", () => {
      const key = open("src/a.ts");

      diffSessionStore.getState().removeUnderPath("w1", "src", false);

      expect(Object.keys(sessions())).toEqual([key]);
    });

    it("leaves the sessions of other workspaces alone", () => {
      open("a.ts", { workspaceId: "w2" });

      diffSessionStore.getState().removeUnderPath("w1", "a.ts", false);

      expect(Object.keys(sessions())).toEqual([diffSessionKey("w2", "a.ts")]);
    });
  });

  it("removes the sessions of a workspace", () => {
    open("a.ts");
    const kept = open("a.ts", { workspaceId: "w2" });

    diffSessionStore.getState().removeWorkspace("w1");

    expect(Object.keys(sessions())).toEqual([kept]);
  });
});
