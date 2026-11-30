import { describe, expect, it } from "vitest";
import { normalizeCreateWorkspaceInput } from "./workspaceStoreMutations";

describe("workspaceStoreMutations", () => {
  it("normalizes create-workspace input and applies defaults", () => {
    expect(
      normalizeCreateWorkspaceInput({
        name: "  feature-a  ",
      }),
    ).toEqual({
      normalizedName: "feature-a",
      normalizedBranch: "main",
    });
  });
});
