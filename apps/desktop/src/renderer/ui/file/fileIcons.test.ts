import { describe, expect, it } from "vitest";
import { getFileIcon } from "./fileIcons";

describe("getFileIcon", () => {
  it("uses the html icon for html files", () => {
    expect(getFileIcon("src/index.html", false)).toContain("/material-icons/html.svg");
  });

  it("uses the yaml icon for yaml files", () => {
    expect(getFileIcon("src/index.yaml", false)).toContain("/material-icons/yaml.svg");
    expect(getFileIcon("src/index.yml", false)).toContain("/material-icons/yaml.svg");
  });

  it("uses the php icon for php files", () => {
    expect(getFileIcon("src/index.php", false)).toContain("/material-icons/php.svg");
  });

  it("uses the tex icon for tex files", () => {
    expect(getFileIcon("src/index.tex", false)).toContain("/material-icons/tex.svg");
  });

  it("uses the typescript icon for ts files", () => {
    expect(getFileIcon("src/index.ts", false)).toContain("/material-icons/typescript.svg");
  });

  it("uses the typescript definition icon for d.ts files", () => {
    expect(getFileIcon("src/index.d.ts", false)).toContain("/material-icons/typescript-def.svg");
  });

  describe("app-specific folder overrides", () => {
    it("uses folder-context icon for .my-context folder (collapsed)", () => {
      expect(getFileIcon(".my-context", true, false)).toContain("/material-icons/folder-context.svg");
    });

    it("uses folder-context-open icon for .my-context folder (expanded)", () => {
      expect(getFileIcon(".my-context", true, true)).toContain("/material-icons/folder-context-open.svg");
    });

    it("resolves .my-context from a nested path", () => {
      expect(getFileIcon("workspace/.my-context", true, false)).toContain("/material-icons/folder-context.svg");
      expect(getFileIcon("workspace/.my-context", true, true)).toContain("/material-icons/folder-context-open.svg");
    });
  });

  describe("generated folder mappings still work", () => {
    it("uses folder-context icon for .context folder (collapsed)", () => {
      expect(getFileIcon(".context", true, false)).toContain("/material-icons/folder-context.svg");
    });

    it("uses folder-context-open icon for .context folder (expanded)", () => {
      expect(getFileIcon(".context", true, true)).toContain("/material-icons/folder-context-open.svg");
    });
  });
});
