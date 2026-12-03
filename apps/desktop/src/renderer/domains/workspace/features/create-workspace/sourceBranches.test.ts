import { describe, expect, it } from "vitest";
import { sourceBranchOptions } from "./sourceBranches";

describe("sourceBranches", () => {
  it("prefers main when available", () => {
    expect(sourceBranchOptions(["feature/a", "master", "main"], "develop")).toEqual({
      options: ["feature/a", "master", "main"],
      preferred: "main",
    });
  });

  it("falls back to master when repo default is master and branch list is empty", () => {
    expect(sourceBranchOptions([], "master")).toEqual({
      options: ["master"],
      preferred: "master",
    });
  });

  it("falls back to repo default branch when branch list is empty", () => {
    expect(sourceBranchOptions([], "develop")).toEqual({
      options: ["develop"],
      preferred: "develop",
    });
  });
});
