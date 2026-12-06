import { describe, expect, it } from "vitest";
import { parseBrowserCall } from "./browser";

const ok = (details: Record<string, unknown>) => ({ text: "", details, isError: false });

describe("parseBrowserCall", () => {
  it.each([
    ["browser_list", {}, { tabs: [{}, {}] }, "listTabs", "", [{ key: "tabs", count: 2, color: "info.main" }]],
    ["browser_open", { url: "localhost:3000" }, { consoleErrors: 0 }, "open", "localhost:3000", []],
    ["browser_reload", {}, { url: "http://localhost:3000/" }, "reload", "http://localhost:3000/", []],
    ["browser_click", { ref: 12 }, {}, "click", "ref=12", []],
    [
      "browser_console",
      { levels: ["error", "warning"] },
      { entries: [{}] },
      "console",
      "error, warning",
      [{ key: "entries", count: 1, color: "info.main" }],
    ],
    [
      "browser_network",
      { requestId: "r9" },
      { truncated: true },
      "responseBody",
      "r9",
      [{ key: "truncated", color: "warning.main" }],
    ],
    ["browser_snapshot", { selector: "main" }, { url: "http://a/" }, "snapshot", "main", []],
    ["browser_snapshot", {}, { url: "http://a/" }, "snapshot", "http://a/", []],
    [
      "browser_eval",
      { expression: "document\n  .title" },
      { type: "string" },
      "eval",
      "document .title",
      [{ text: "string", color: "text.secondary" }],
    ],
  ])("describes %s with %j", (tool, args, details, action, target, badges) => {
    expect(parseBrowserCall(tool, args, ok(details))).toMatchObject({ action, target, badges });
  });

  it("shows how a load went: failed, still loading, the errors it logged", () => {
    const call = parseBrowserCall(
      "browser_open",
      { url: "http://localhost:3000" },
      ok({ loadError: "ERR_CONNECTION_REFUSED", loading: true, consoleErrors: 2, failedRequests: 1 }),
    );
    expect(call.badges).toEqual([
      { key: "loadFailed", color: "error.main" },
      { key: "stillLoading", color: "warning.main" },
      { key: "consoleErrors", count: 2, color: "error.main" },
      { key: "failedRequests", count: 1, color: "warning.main" },
    ]);
  });

  it("shows what was typed into which element, and a submit", () => {
    const call = parseBrowserCall("browser_type", { ref: 4, text: "hello", submit: true }, ok({ consoleErrors: 1 }));
    expect(call.target).toBe('"hello" → ref=4');
    expect(call.badges.map((badge) => badge.key)).toEqual(["submit", "consoleErrors"]);
  });

  it("names the request scope of a network list and the size of a screenshot", () => {
    expect(parseBrowserCall("browser_network", { failedOnly: false }, ok({ requests: [] })).badges).toEqual([
      { key: "allRequests", color: "text.secondary" },
      { key: "requests", count: 0, color: "info.main" },
    ]);
    expect(parseBrowserCall("browser_screenshot", { fullPage: true }, ok({ width: 1280, height: 900 })).badges).toEqual(
      [
        { key: "fullPage", color: "text.secondary" },
        { text: "1280×900", color: "text.secondary" },
      ],
    );
  });

  it("ignores the details of a failed call", () => {
    const failed = { text: "browser_list: the Yishan desktop app is not open", details: { tabs: [] }, isError: true };
    expect(parseBrowserCall("browser_list", {}, failed).badges).toEqual([]);
  });
});
