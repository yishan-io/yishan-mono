import { describe, expect, it } from "vitest";
import { isDeletedPathDirectory } from "./rightPaneDelete";

describe("isDeletedPathDirectory", () => {
  it("returns true for folder paths", () => {
    expect(isDeletedPathDirectory(["src/", "src/a.ts", "README.md"], "src")).toBe(true);
  });

  it("returns false for file paths", () => {
    expect(isDeletedPathDirectory(["src/", "src/a.ts", "README.md"], "README.md")).toBe(false);
  });
});
