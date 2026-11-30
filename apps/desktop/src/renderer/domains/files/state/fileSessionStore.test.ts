import { afterEach, describe, expect, it } from "vitest";
import {
  type FileSession,
  type OpenFileSessionInput,
  fileSessionKey,
  fileSessionStore,
  isFileSessionModified,
  normalizeSessionPath,
} from "./fileSessionStore";

const initial = fileSessionStore.getState();
const open = (path: string, extra: Partial<OpenFileSessionInput> = {}) =>
  fileSessionStore.getState().open({ workspaceId: "w1", path, view: "file", preview: false, ...extra });
const sessions = () => fileSessionStore.getState().sessions;

afterEach(() => {
  fileSessionStore.setState(initial, true);
});

describe("fileSessionStore", () => {
  it("keys a session by workspace and normalized path", () => {
    expect(normalizeSessionPath("./src//a.ts/")).toBe("src/a.ts");
    expect(fileSessionKey("w1", "/src/a.ts")).toBe(fileSessionKey("w1", "src/a.ts"));
    expect(fileSessionKey("w1", "a.ts")).not.toBe(fileSessionKey("w2", "a.ts"));
  });

  it("opens one session per file and reveals the one that exists", () => {
    const first = open("src/a.ts", { content: "a" });
    fileSessionStore.getState().update(first, { reveal: false });

    const second = open("./src/a.ts", { content: "ignored" });

    expect(second).toBe(first);
    expect(Object.keys(sessions())).toHaveLength(1);
    expect(sessions()[first]).toMatchObject({ reveal: true, content: "a", savedContent: "a", isLoaded: true });
  });

  it("marks a session without content as not loaded, and media and unsupported types as loaded", () => {
    const text = open("a.ts");
    const media = open("logo.png", { view: "media" });
    const binary = open("data.sqlite", { unsupported: "type" });
    expect([text, media, binary].map((key) => sessions()[key]?.isLoaded)).toEqual([false, true, true]);
  });

  it("derives modified from content and saved content, never for media", () => {
    const key = open("a.ts", { content: "a" });
    expect(isFileSessionModified(sessions()[key] as FileSession)).toBe(false);

    fileSessionStore.getState().setContent(key, "b");
    expect(isFileSessionModified(sessions()[key] as FileSession)).toBe(true);

    fileSessionStore.getState().markSaved(key);
    expect(isFileSessionModified(sessions()[key] as FileSession)).toBe(false);
    expect(isFileSessionModified({ ...(sessions()[key] as FileSession), view: "media", content: "x" })).toBe(false);
  });

  describe("preview slot", () => {
    it("is one per workspace: a new preview replaces the current one and names it", () => {
      const first = open("a.ts", { preview: true });
      const other = fileSessionStore.getState().open({ workspaceId: "w2", path: "a.ts", view: "file", preview: true });

      const second = open("b.ts", { preview: true });

      expect(sessions()[first]).toBeUndefined();
      expect(sessions()[other]).toBeDefined();
      expect(sessions()[second]).toMatchObject({ preview: true, replaces: first });
    });

    it("is shared by file and media sessions", () => {
      const first = open("a.ts", { preview: true });

      const second = open("logo.png", { view: "media", preview: true });

      expect(sessions()[first]).toBeUndefined();
      expect(sessions()[second]?.replaces).toBe(first);
    });

    it("is not taken by a permanent session", () => {
      const first = open("a.ts", { preview: true });

      const second = open("b.ts");

      expect(sessions()[first]).toBeDefined();
      expect(sessions()[second]).toMatchObject({ preview: false, replaces: undefined });
    });

    it("promotes a preview that is opened for real, but never demotes a permanent session", () => {
      const key = open("a.ts", { preview: true });
      open("a.ts", { preview: true });
      expect(sessions()[key]?.preview).toBe(true);

      open("a.ts");
      expect(sessions()[key]?.preview).toBe(false);

      open("a.ts", { preview: true });
      expect(sessions()[key]?.preview).toBe(false);
    });

    it("is promoted by an edit, not by an edit that restores the saved content", () => {
      const key = open("a.ts", { preview: true, content: "a" });
      fileSessionStore.getState().setContent(key, "a");
      expect(sessions()[key]?.preview).toBe(true);

      fileSessionStore.getState().setContent(key, "b");
      expect(sessions()[key]?.preview).toBe(false);
    });

    it("is promoted explicitly", () => {
      const key = open("a.ts", { preview: true });
      fileSessionStore.getState().promote(key);
      expect(sessions()[key]?.preview).toBe(false);
    });
  });

  describe("disk state", () => {
    it("loads content and marks a missing file deleted", () => {
      const key = open("a.ts");

      fileSessionStore.getState().applyDisk(key, { content: "disk", deleted: false });
      expect(sessions()[key]).toMatchObject({
        content: "disk",
        savedContent: "disk",
        isLoaded: true,
        isDeleted: false,
      });

      fileSessionStore.getState().applyDisk(key, { content: "", deleted: true });
      expect(sessions()[key]).toMatchObject({ content: "", isDeleted: true });
    });

    it("keeps unsaved edits", () => {
      const key = open("a.ts", { content: "a" });
      fileSessionStore.getState().setContent(key, "edited");

      fileSessionStore.getState().applyDisk(key, { content: "disk", deleted: false });
      fileSessionStore.getState().applyDisk(key, { content: "", deleted: true });

      expect(sessions()[key]).toMatchObject({ content: "edited", savedContent: "a", isDeleted: false });
    });

    it("shows an edit to a deleted file as no longer deleted", () => {
      const key = open("a.ts", { content: "a" });
      fileSessionStore.getState().applyDisk(key, { content: "", deleted: true });

      fileSessionStore.getState().setContent(key, "again");

      expect(sessions()[key]?.isDeleted).toBe(false);
    });

    it("turns into unsupported for size, dropping content", () => {
      const key = open("big.log");
      fileSessionStore.getState().setUnsupported(key, "size");
      expect(sessions()[key]).toMatchObject({ unsupported: "size", isLoaded: true, content: "" });
    });
  });

  describe("renamePath", () => {
    it("re-keys a renamed file; the new session replaces the old and does not reveal", () => {
      const key = open("src/a.ts", { content: "a" });
      fileSessionStore.getState().setContent(key, "edited");

      fileSessionStore.getState().renamePath("w1", "src/a.ts", "src/b.ts");

      const next = fileSessionKey("w1", "src/b.ts");
      expect(sessions()[key]).toBeUndefined();
      expect(sessions()[next]).toMatchObject({
        key: next,
        path: "src/b.ts",
        content: "edited",
        savedContent: "a",
        reveal: false,
        replaces: key,
      });
    });

    it("re-keys files under a renamed directory in the workspace only", () => {
      open("src/a.ts");
      open("src/sub/b.ts", { view: "media" });
      open("srcother/c.ts");
      fileSessionStore.getState().open({ workspaceId: "w2", path: "src/a.ts", view: "file", preview: false });

      fileSessionStore.getState().renamePath("w1", "src", "lib");

      expect(
        Object.values(sessions())
          .map((session) => `${session.workspaceId}:${session.path}`)
          .sort(),
      ).toEqual(["w1:lib/a.ts", "w1:lib/sub/b.ts", "w1:srcother/c.ts", "w2:src/a.ts"]);
    });
  });

  it("removes the sessions of a deleted file or directory", () => {
    open("src/a.ts");
    open("src/sub/b.png", { view: "media" });
    open("srcother.ts");
    const keep = open("README.md");

    fileSessionStore.getState().removeUnderPath("w1", "src", true);
    expect(Object.keys(sessions()).sort()).toEqual(
      [fileSessionKey("w1", "README.md"), fileSessionKey("w1", "srcother.ts")].sort(),
    );

    fileSessionStore.getState().removeUnderPath("w1", "README.md", false);
    expect(sessions()[keep]).toBeUndefined();
  });

  it("removes every session of a workspace", () => {
    open("a.ts");
    const other = fileSessionStore.getState().open({ workspaceId: "w2", path: "a.ts", view: "file", preview: false });

    fileSessionStore.getState().removeWorkspace("w1");

    expect(Object.keys(sessions())).toEqual([other]);
  });
});
