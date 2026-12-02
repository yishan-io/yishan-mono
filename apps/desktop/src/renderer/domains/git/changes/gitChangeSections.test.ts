import { describe, expect, it } from "vitest";
import { countUniqueChangedPaths, processGitChangeSections, sumGitChangeLines } from "./gitChangeSections";

const change = (path: string, kind: string, additions = 0, deletions = 0) => ({ path, kind, additions, deletions });

describe("processGitChangeSections", () => {
  it("dedupes paths and keeps the strongest kind and the largest line counts", () => {
    const sections = processGitChangeSections({
      staged: [change("a.ts", "modified", 3, 1), change("a.ts", "added", 1, 4)],
      unstaged: [],
      untracked: [],
    });

    expect(sections.staged).toEqual([change("a.ts", "added", 3, 4)]);
  });

  it("pairs an unstaged delete with an untracked add as one rename carrying both line counts", () => {
    const sections = processGitChangeSections({
      staged: [],
      unstaged: [change("src/old.ts", "deleted", 0, 12)],
      untracked: [change("src/new.ts", "added", 15, 0), change("README.md", "added", 2, 0)],
    });

    expect(sections.unstaged).toEqual([change("src/new.ts", "renamed", 15, 12)]);
    expect(sections.untracked).toEqual([change("README.md", "added", 2, 0)]);
  });

  it("shows unknown kinds as modified", () => {
    expect(
      processGitChangeSections({ staged: [change("a.ts", "typechange")], unstaged: [], untracked: [] }).staged,
    ).toEqual([change("a.ts", "modified")]);
  });
});

describe("change totals", () => {
  it("sums lines and counts distinct paths across the branch diff and the sections", () => {
    const sections = processGitChangeSections({
      staged: [change("a.ts", "modified", 2, 1)],
      unstaged: [change("b.ts", "modified", 3, 0)],
      untracked: [],
    });

    expect(sumGitChangeLines(sections)).toEqual({ additions: 5, deletions: 1 });
    expect(countUniqueChangedPaths(["a.ts", "c.ts"], sections)).toBe(3);
  });
});
