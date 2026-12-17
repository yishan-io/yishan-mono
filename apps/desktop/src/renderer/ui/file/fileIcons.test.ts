import {
  LuFile,
  LuFileCode,
  LuFileCog,
  LuFileImage,
  LuFileJson,
  LuFileText,
  LuFolder,
  LuFolderDot,
  LuFolderOpen,
  LuFolderOpenDot,
} from "react-icons/lu";
import { describe, expect, it } from "vitest";
import { getFileIcon } from "./fileIcons";

describe("getFileIcon", () => {
  it("draws a file by its broad kind", () => {
    expect(getFileIcon("src/App.tsx", false)).toBe(LuFileCode);
    expect(getFileIcon("main.go", false)).toBe(LuFileCode);
    expect(getFileIcon("docs/README.md", false)).toBe(LuFileText);
    expect(getFileIcon("package.json", false)).toBe(LuFileJson);
    expect(getFileIcon("logo.PNG", false)).toBe(LuFileImage);
    expect(getFileIcon("config.yml", false)).toBe(LuFileCog);
  });

  it("treats dotfiles and build files as settings", () => {
    expect(getFileIcon(".gitignore", false)).toBe(LuFileCog);
    expect(getFileIcon("Dockerfile", false)).toBe(LuFileCog);
    expect(getFileIcon("go.mod", false)).toBe(LuFileCog);
  });

  it("falls back to a plain file", () => {
    expect(getFileIcon("notes.unknownext", false)).toBe(LuFile);
  });

  it("draws folders open or closed", () => {
    expect(getFileIcon("src", true, false)).toBe(LuFolder);
    expect(getFileIcon("src", true, true)).toBe(LuFolderOpen);
  });

  it("marks context folders with a dot, nested paths included", () => {
    expect(getFileIcon(".my-context", true, false)).toBe(LuFolderDot);
    expect(getFileIcon("workspace/.my-context", true, true)).toBe(LuFolderOpenDot);
    expect(getFileIcon(".dev-context", true, false)).toBe(LuFolderDot);
  });
});
