import { describe, expect, it } from "vitest";
import { isOnlyPrefix, resolveTargetBranch, suggestTargetBranch, toBranchName } from "./targetBranch";

describe("targetBranch", () => {
  it("normalizes branch names", () => {
    expect(toBranchName("  Team Core/Fix Login Timeout  ")).toBe("team-core/fix-login-timeout");
  });

  it("builds suggested branch from prefix and workspace name", () => {
    expect(suggestTargetBranch("Fix Login Timeout", "team-core/")).toBe("team-core/fix-login-timeout");
  });

  it("detects prefix-only branch input", () => {
    expect(isOnlyPrefix("team-core/", "team-core/")).toBe(true);
    expect(isOnlyPrefix("team-core", "team-core/")).toBe(true);
    expect(isOnlyPrefix("team-core/fix", "team-core/")).toBe(false);
  });

  it("keeps manual non-prefix branch input", () => {
    expect(
      resolveTargetBranch({
        workspaceName: "Fix Login Timeout",
        branchInput: "team-core/manual-branch",
        branchPrefix: "team-core/",
      }),
    ).toBe("team-core/manual-branch");
  });

  it("derives branch from workspace name when input is empty or prefix-only", () => {
    expect(
      resolveTargetBranch({
        workspaceName: "Fix Login Timeout",
        branchInput: "",
        branchPrefix: "team-core/",
      }),
    ).toBe("team-core/fix-login-timeout");

    expect(
      resolveTargetBranch({
        workspaceName: "Fix Login Timeout",
        branchInput: "team-core/",
        branchPrefix: "team-core/",
      }),
    ).toBe("team-core/fix-login-timeout");
  });
});
