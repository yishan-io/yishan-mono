import { describe, expect, it } from "vitest";
import { isCompleteBranch, suggestTargetBranch } from "./targetBranch";

describe("suggestTargetBranch", () => {
  it.each([
    ["  Fix Login Timeout  ", "team-core/", "team-core/fix-login-timeout"],
    ["Team Core//Fix -- Login!", "", "team-core/fix-login"],
    ["x".repeat(80), "", "x".repeat(64)],
    ["  ", "team-core/", "team-core/"],
  ])("turns %j with prefix %j into %j", (name, prefix, expected) => {
    expect(suggestTargetBranch(name, prefix)).toBe(expected);
  });
});

it.each([
  ["feature/a", true],
  ["", false],
  ["team-core/", false],
])("isCompleteBranch(%j) is %s", (branch, expected) => {
  expect(isCompleteBranch(branch)).toBe(expected);
});
