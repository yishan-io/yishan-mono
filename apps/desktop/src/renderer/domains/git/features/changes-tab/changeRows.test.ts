import type { GitChangeFile } from "@yishan-io/core/git";
import { describe, expect, it } from "vitest";
import { buildChangeRows, filterFiles, orderFiles } from "./changeRows";

const file = (path: string): GitChangeFile => ({ path, kind: "modified", additions: 0, deletions: 0 });
const files = [file("readme.md"), file("cmd/server/main.go"), file("api/routes.go"), file("api/handlers/files.go")];

const describeRows = (rows: ReturnType<typeof buildChangeRows>) =>
  rows.map((row) => `${"  ".repeat(row.depth)}${row.kind === "dir" ? `${row.name}/ ${row.count}` : row.file.path}`);

describe("buildChangeRows", () => {
  it("lists files in their given order with the folder beside each", () => {
    const rows = buildChangeRows(files, "list", "unstaged", new Set());

    expect(rows.map((row) => (row.kind === "file" ? row.dir : ""))).toEqual(["", "cmd/server", "api", "api/handlers"]);
  });

  it("builds a tree with folders first and single-folder chains folded into one row", () => {
    expect(describeRows(buildChangeRows(files, "tree", "unstaged", new Set()))).toEqual([
      "api/ 2",
      "  handlers/ 1",
      "    api/handlers/files.go",
      "  api/routes.go",
      "cmd/server/ 1",
      "  cmd/server/main.go",
      "readme.md",
    ]);
  });

  it("leaves out what is inside a folded folder", () => {
    const rows = buildChangeRows(files, "tree", "unstaged", new Set(["unstaged::api"]));

    expect(describeRows(rows)).toEqual(["api/ 2", "cmd/server/ 1", "  cmd/server/main.go", "readme.md"]);
  });
});

describe("orderFiles", () => {
  it("puts files in tree order so a shift-click range matches the rows", () => {
    expect(orderFiles(files, "tree").map((f) => f.path)).toEqual([
      "api/handlers/files.go",
      "api/routes.go",
      "cmd/server/main.go",
      "readme.md",
    ]);
  });
});

describe("filterFiles", () => {
  it("keeps paths holding the text, ignoring case", () => {
    expect(filterFiles(files, " API ").map((f) => f.path)).toEqual(["api/routes.go", "api/handlers/files.go"]);
  });
});
