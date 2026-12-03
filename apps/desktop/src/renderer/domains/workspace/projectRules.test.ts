import { describe, expect, it } from "vitest";
import { isFolderWorkspace, isGitWorkspace, supportsGitFeatures } from "./projectRules";

describe("projectRules", () => {
  it("treats unknown sourceType as non-git and everything else as git-capable", () => {
    expect(supportsGitFeatures("unknown")).toBe(false);
    expect(supportsGitFeatures("git")).toBe(true);
    expect(supportsGitFeatures("git-local")).toBe(true);
    // Missing/null sourceType keeps legacy records git-capable.
    expect(supportsGitFeatures(undefined)).toBe(true);
    expect(supportsGitFeatures(null)).toBe(true);
  });
});

describe("isGitWorkspace", () => {
  it("is false for a local folder and for a workspace of a non-git project", () => {
    expect(isGitWorkspace({ kind: "worktree" }, { sourceType: "git" })).toBe(true);
    expect(isGitWorkspace({ kind: "worktree" }, { sourceType: "unknown" })).toBe(false);
    expect(isGitWorkspace({ kind: "folder" }, undefined)).toBe(false);
  });
});

describe("isFolderWorkspace", () => {
  it("is true only for the folder kind", () => {
    expect(isFolderWorkspace({ kind: "folder" })).toBe(true);
    expect(isFolderWorkspace({ kind: "worktree" })).toBe(false);
    expect(isFolderWorkspace({ kind: "primary" })).toBe(false);
    expect(isFolderWorkspace(undefined)).toBe(false);
  });
});
