import { describe, expect, it } from "vitest";

import { processGitChangeSections } from "./changeSections";
import { combineWorkspaceChanges, getWorkspaceTargetBranch } from "./workspaceChanges";

const sections = processGitChangeSections({
  unstaged: [{ path: "a.ts", kind: "modified", additions: 3, deletions: 1 }],
  staged: [],
  untracked: [],
});
const branch = { fileCount: 2, additions: 10, deletions: 2, files: ["a.ts", "b.ts"] };

describe("combineWorkspaceChanges", () => {
  it("adds the working tree to the branch's commits, counting each path once", () => {
    expect(combineWorkspaceChanges(sections, branch, true)).toEqual({ files: 2, additions: 13, deletions: 3 });
  });

  it("stays at zero until every part it needs is known", () => {
    expect(combineWorkspaceChanges(sections, undefined, true)).toEqual({ files: 0, additions: 0, deletions: 0 });
    expect(combineWorkspaceChanges(sections, undefined, false)).toEqual({ files: 1, additions: 3, deletions: 1 });
  });
});

describe("getWorkspaceTargetBranch", () => {
  it("compares with the source branch on the remote", () => {
    expect(getWorkspaceTargetBranch({ sourceBranch: "main" } as never)).toBe("origin/main");
    expect(getWorkspaceTargetBranch({ sourceBranch: "upstream/dev" } as never)).toBe("upstream/dev");
    expect(getWorkspaceTargetBranch(undefined)).toBe("");
  });
});
