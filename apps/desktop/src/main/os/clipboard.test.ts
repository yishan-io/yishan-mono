import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readClipboardFilePaths } from "./clipboard";

const mocks = vi.hoisted(() => ({
  readCommandOutput: vi.fn(),
  clipboardRead: vi.fn(),
  clipboardReadText: vi.fn(),
}));

vi.mock("./process", () => ({
  readCommandOutput: mocks.readCommandOutput,
}));

vi.mock("electron", () => ({
  clipboard: {
    read: mocks.clipboardRead,
    readText: mocks.clipboardReadText,
  },
}));

describe("readClipboardFilePaths", () => {
  const originalPlatform = process.platform;

  const setPlatform = (platform: NodeJS.Platform) => {
    Object.defineProperty(process, "platform", {
      configurable: true,
      value: platform,
    });
  };

  beforeEach(() => {
    mocks.readCommandOutput.mockReset();
    mocks.clipboardRead.mockReset();
    mocks.clipboardReadText.mockReset();

    mocks.clipboardRead.mockResolvedValue([]);
    mocks.clipboardReadText.mockResolvedValue("");
  });

  afterEach(() => {
    setPlatform(originalPlatform);
  });

  it("returns success when Electron clipboard text contains one absolute path", async () => {
    setPlatform("darwin");
    mocks.clipboardRead.mockResolvedValue([{ types: ["public.utf8-plain-text"] }]);
    mocks.clipboardReadText.mockResolvedValue("/Users/test/Desktop/a.md");

    const result = await readClipboardFilePaths();

    expect(result).toEqual({
      kind: "success",
      sourcePaths: ["/Users/test/Desktop/a.md"],
      clipboardFormats: ["public.utf8-plain-text"],
      strategy: "electron-clipboard-readText",
    });
    expect(mocks.readCommandOutput).not.toHaveBeenCalled();
  });

  it("preserves macOS fallback extraction through osascript aliases", async () => {
    setPlatform("darwin");
    mocks.clipboardRead.mockResolvedValue([{ types: ["public.file-url"] }]);
    mocks.clipboardReadText.mockResolvedValue("");
    mocks.readCommandOutput.mockResolvedValue("/Users/test/Desktop/from-alias.txt\n");

    const result = await readClipboardFilePaths();

    expect(result).toEqual({
      kind: "success",
      sourcePaths: ["/Users/test/Desktop/from-alias.txt"],
      clipboardFormats: ["public.file-url"],
      strategy: "darwin-aliases",
    });
    expect(mocks.readCommandOutput).toHaveBeenCalledTimes(1);
  });

  it("preserves Windows fallback extraction through FileDropList", async () => {
    setPlatform("win32");
    mocks.clipboardRead.mockResolvedValue([{ types: ["FileNameW"] }]);
    mocks.clipboardReadText.mockResolvedValue("");
    mocks.readCommandOutput.mockResolvedValue("C:\\Users\\test\\Desktop\\from-windows.txt\n");

    const result = await readClipboardFilePaths();

    expect(result).toEqual({
      kind: "success",
      sourcePaths: ["C:\\Users\\test\\Desktop\\from-windows.txt"],
      clipboardFormats: ["FileNameW"],
      strategy: "win32-file-drop-list",
    });
  });

  it("returns permission-denied when all darwin extraction attempts are denied", async () => {
    setPlatform("darwin");
    mocks.clipboardRead.mockResolvedValue([{ types: ["public.file-url"] }]);
    mocks.clipboardReadText.mockRejectedValue(new Error("Not allowed to read clipboard"));
    mocks.readCommandOutput.mockRejectedValue(new Error("Operation not permitted"));

    const result = await readClipboardFilePaths();

    expect(result).toMatchObject({
      kind: "permission-denied",
      sourcePaths: [],
      clipboardFormats: ["public.file-url"],
    });
  });

  it("returns unsupported on non-darwin and non-win32 platforms", async () => {
    setPlatform("linux");
    mocks.clipboardRead.mockResolvedValue([{ types: ["text/plain"] }]);
    mocks.clipboardReadText.mockResolvedValue("not-a-path");

    const result = await readClipboardFilePaths();

    expect(result).toEqual({
      kind: "unsupported",
      sourcePaths: [],
      clipboardFormats: ["text/plain"],
      strategy: "platform-gate",
      message: "Native external clipboard extraction is not supported on linux.",
    });
  });
});
