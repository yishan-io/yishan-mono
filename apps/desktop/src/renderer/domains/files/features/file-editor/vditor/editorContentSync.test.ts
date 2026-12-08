import { describe, expect, it } from "vitest";
import { normalizeMarkdown, shouldApplyExternalContent } from "./editorContentSync";

describe("normalizeMarkdown", () => {
  it.each([
    ["trims a single trailing newline", "hello\n", "hello"],
    ["trims multiple trailing newlines", "hello\n\n\n", "hello"],
    ["preserves content without trailing newlines", "hello", "hello"],
    ["preserves internal newlines", "line1\nline2", "line1\nline2"],
    ["returns empty string for newline-only input", "\n", ""],
    ["returns empty string for empty input", "", ""],
    ["collapses CRLF to LF before trimming", "hello\r\nworld\r\n", "hello\nworld"],
    ["handles mixed CRLF and LF", "line1\r\nline2\n\r\n", "line1\nline2"],
    ["handles CRLF-only content", "\r\n", ""],
  ])("%s", (_name, input, expected) => {
    expect(normalizeMarkdown(input)).toBe(expected);
  });
});

describe("shouldApplyExternalContent", () => {
  it.each([
    ["content is the same", "# hello", "# hello", false],
    ["only the trailing newline differs in incoming", "# hello", "# hello\n", false],
    ["only the trailing newline differs in emitted", "# hello\n", "# hello", false],
    ["content genuinely differs", "# hello", "# goodbye", true],
    ["both are empty", "", "", false],
    ["emitted is empty and incoming has content", "", "# new", true],
    ["incoming is empty and emitted has content", "# old", "", true],
    ["incoming uses CRLF but content matches", "# hello\n", "# hello\r\n", false],
    ["emitted uses CRLF and incoming matches", "# hello\r\n", "# hello\n", false],
  ])("applies when %s: %s", (_name, emitted, incoming, expected) => {
    expect(shouldApplyExternalContent(emitted, incoming)).toBe(expected);
  });
});
