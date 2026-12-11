import { describe, expect, it } from "vitest";
import { formatMcpOutput, parseMcpCall } from "./mcp";

describe("parseMcpCall", () => {
  it("names the action and sums up the arguments", () => {
    const call = parseMcpCall("type_text", { app: "TextEdit", text: "Hello from ys." });
    expect(call).toEqual({
      action: "Type text",
      target: "TextEdit · Hello from ys.",
      entries: [
        ["app", "TextEdit"],
        ["text", "Hello from ys."],
      ],
    });
  });

  it("leaves objects and flags out of the summary but lists them", () => {
    const call = parseMcpCall("search", { query: "auth", filter: { lang: "go" }, exact: true, limit: 5 });
    expect(call.target).toBe("auth · 5");
    expect(call.entries).toContainEqual(["filter", '{\n  "lang": "go"\n}']);
  });

  it("shortens long values to one line", () => {
    const { target } = parseMcpCall("save", { text: `first line\n${"x".repeat(80)}` });
    expect(target).toHaveLength(60);
    expect(target.startsWith("first line x")).toBe(true);
    expect(target.endsWith("…")).toBe(true);
  });
});

describe("formatMcpOutput", () => {
  it("indents compact JSON", () => {
    expect(formatMcpOutput('{"ok":true}')).toBe('{\n  "ok": true\n}');
  });

  it.each([["plain text"], ["[not json"], ['{"id":12345678901234567890}'], ['{ "ok": true }']])(
    "leaves %s as it is",
    (text) => {
      expect(formatMcpOutput(text)).toBe(text);
    },
  );
});
