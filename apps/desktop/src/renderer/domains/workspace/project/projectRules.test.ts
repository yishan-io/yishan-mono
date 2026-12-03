import { describe, expect, it } from "vitest";
import { isGitWorkspace, moveId, supportsGitFeatures } from "./projectRules";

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

describe("moveId", () => {
  it("moves an ID before or after another and leaves unknown IDs alone", () => {
    expect(moveId(["a", "b", "c", "d"], "d", "b", "before")).toEqual(["a", "d", "b", "c"]);
    expect(moveId(["a", "b", "c", "d"], "a", "c", "after")).toEqual(["b", "c", "a", "d"]);
    const ids = ["a", "b"];
    expect(moveId(ids, "missing", "a", "after")).toBe(ids);
    expect(moveId(ids, "a", "a", "after")).toBe(ids);
  });
});
