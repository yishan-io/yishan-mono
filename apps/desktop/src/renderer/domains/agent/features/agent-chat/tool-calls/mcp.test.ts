import { describe, expect, it } from "vitest";
import { parseMcpCall } from "./mcp";

describe("parseMcpCall", () => {
  it("names the action and sums up the arguments", () => {
    const call = parseMcpCall("open_computer_use", "type_text", { app: "TextEdit", text: "Hello from ys." });
    expect(call).toEqual({
      action: "Type text",
      target: "TextEdit · Hello from ys.",
      entries: [
        ["app", "TextEdit"],
        ["text", "Hello from ys."],
      ],
      actsOnDesktop: true,
    });
  });

  it("leaves objects and flags out of the summary but lists them", () => {
    const call = parseMcpCall("docs", "search", { query: "auth", filter: { lang: "go" }, exact: true, limit: 5 });
    expect(call.target).toBe("auth · 5");
    expect(call.entries).toContainEqual(["filter", '{"lang":"go"}']);
    expect(call.actsOnDesktop).toBe(false);
  });

  it("shortens long values to one line", () => {
    const { target } = parseMcpCall("docs", "save", { text: `first line\n${"x".repeat(80)}` });
    expect(target).toHaveLength(60);
    expect(target.startsWith("first line x")).toBe(true);
    expect(target.endsWith("…")).toBe(true);
  });
});
