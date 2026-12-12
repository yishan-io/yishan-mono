import type { GitChangeSections } from "@yishan-io/core/git";
import { describe, expect, it } from "vitest";

import { buildChangeList, committedFiles, splitPath } from "./changeList";

const sections: GitChangeSections = {
  staged: [{ path: "src/a.ts", kind: "modified", additions: 2, deletions: 1 }],
  unstaged: [{ path: "src/a.ts", kind: "modified", additions: 3, deletions: 0 }],
  untracked: [{ path: "notes.md", kind: "untracked", additions: 4, deletions: 0 }],
};
const committed = [
  { path: "src/a.ts", status: "M" },
  { path: "src/gone.ts", status: "D" },
];

describe("buildChangeList", () => {
  it("lists working-tree changes once each, read from the working tree", () => {
    const list = buildChangeList("uncommitted", sections, committed, "origin/main");
    expect(list.source).toEqual({ kind: "workspace" });
    expect(list.files.map((file) => file.path)).toEqual(["src/a.ts", "notes.md"]);
  });

  it("lists the branch's files against the target branch without counts", () => {
    const list = buildChangeList("committed", sections, committed, "origin/main");
    expect(list.source).toEqual({ kind: "branch", targetBranch: "origin/main" });
    expect(list.files).toEqual([
      { path: "src/a.ts", kind: "modified", additions: null, deletions: null },
      { path: "src/gone.ts", kind: "deleted", additions: null, deletions: null },
    ]);
  });

  it("merges both for all, keeping counts only for files the branch did not commit", () => {
    const list = buildChangeList("all", sections, committed, "origin/main");
    expect(list.files).toEqual([
      { path: "src/a.ts", kind: "modified", additions: null, deletions: null },
      { path: "src/gone.ts", kind: "deleted", additions: null, deletions: null },
      { path: "notes.md", kind: "untracked", additions: 4, deletions: 0 },
    ]);
  });

  it("falls back to the working tree when the workspace has no target branch", () => {
    expect(buildChangeList("all", sections, committed, "").source).toEqual({ kind: "workspace" });
  });
});

describe("splitPath", () => {
  it("splits a path into name and folder", () => {
    expect(splitPath("apps/mobile/x.ts")).toEqual({ name: "x.ts", folder: "apps/mobile" });
    expect(splitPath("x.ts")).toEqual({ name: "x.ts", folder: "" });
  });
});

describe("committedFiles", () => {
  it("names each kind of change and lists a renamed file under its new path", () => {
    const files = committedFiles([
      { path: "new.ts", status: "A" },
      { path: "gone.ts", status: "D" },
      { path: "after.ts", oldPath: "before.ts", status: "R" },
    ]);
    expect(files.map(({ path, kind }) => `${path} ${kind}`)).toEqual([
      "new.ts added",
      "gone.ts deleted",
      "after.ts renamed",
    ]);
  });

  it("is empty for a merge commit, which lists no files", () => {
    expect(committedFiles([])).toEqual([]);
  });
});
