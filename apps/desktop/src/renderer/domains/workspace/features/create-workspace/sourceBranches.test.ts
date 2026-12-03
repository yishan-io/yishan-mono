import { describe, expect, it } from "vitest";
import { defaultSourceBranch, groupSourceBranches } from "./sourceBranches";

describe("groupSourceBranches", () => {
  it("moves main and master to the top and fills the groups the daemon left out", () => {
    expect(groupSourceBranches({ localBranches: ["feature/a", "main", "master"] })).toEqual({
      localBranches: ["main", "master", "feature/a"],
      worktreeBranches: [],
      remoteBranches: [],
    });
  });
});

describe("defaultSourceBranch", () => {
  const choose = (branches: Parameters<typeof groupSourceBranches>[0], projectBranch: string) =>
    defaultSourceBranch(groupSourceBranches(branches), projectBranch);

  it.each([
    ["the remote main", { localBranches: ["main"], remoteBranches: ["origin/main"] }, "develop", "origin/main"],
    ["the local main", { localBranches: ["feature/a", "main", "master"] }, "develop", "main"],
    ["master when the project is on it", { localBranches: ["main", "master"] }, "master", "master"],
    ["the project's branch without main or master", { localBranches: ["a", "develop"] }, "develop", "develop"],
    ["the first branch when nothing else matches", { localBranches: ["a", "b"] }, "gone", "a"],
    ["nothing without branches", {}, "main", ""],
  ])("prefers %s", (_label, branches, projectBranch, expected) => {
    expect(choose(branches, projectBranch)).toBe(expected);
  });
});
