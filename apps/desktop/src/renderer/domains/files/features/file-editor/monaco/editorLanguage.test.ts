import { describe, expect, it } from "vitest";
import { getLanguageId } from "./editorLanguage";

describe("getLanguageId", () => {
  it("returns null for unsupported file types", () => {
    expect(getLanguageId("file.unknown")).toBeNull();
  });

  it("returns null for files without extension", () => {
    expect(getLanguageId("Makefile")).toBeNull();
  });

  it("returns 'typescript' for TypeScript files", () => {
    expect(getLanguageId("main.ts")).toBe("typescript");
  });

  it("returns 'typescript' for TSX files", () => {
    expect(getLanguageId("app.tsx")).toBe("typescript");
  });

  it("returns 'javascript' for JS files", () => {
    expect(getLanguageId("index.js")).toBe("javascript");
  });

  it("returns 'javascript' for JSX files", () => {
    expect(getLanguageId("component.jsx")).toBe("javascript");
  });

  it("returns 'python' for Python files", () => {
    expect(getLanguageId("script.py")).toBe("python");
  });

  it("returns 'go' for Go files", () => {
    expect(getLanguageId("main.go")).toBe("go");
  });

  it("returns 'rust' for Rust files", () => {
    expect(getLanguageId("lib.rs")).toBe("rust");
  });

  it("returns 'html' for HTML files", () => {
    expect(getLanguageId("index.html")).toBe("html");
  });

  it("returns 'json' for JSON files", () => {
    expect(getLanguageId("package.json")).toBe("json");
  });

  it("returns 'markdown' for Markdown files", () => {
    expect(getLanguageId("README.md")).toBe("markdown");
  });

  it("resolves Windows-style paths correctly", () => {
    expect(getLanguageId("C:\\Users\\dev\\project\\main.go")).toBe("go");
  });
});
