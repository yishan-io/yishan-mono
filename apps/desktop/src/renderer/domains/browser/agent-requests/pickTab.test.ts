import { describe, expect, it } from "vitest";
import type { BrowserSession } from "../state/browserSessionStore";
import { agentUrl, pickOpenTab, pickTab, sameAddress, tabsOf } from "./pickTab";

function tab(id: string, url: string, workspaceId = "ws"): BrowserSession {
  return { id, workspaceId, url, title: id, shouldSelect: false };
}

const sessions = Object.fromEntries(
  [
    tab("old", "http://localhost:3000/"),
    tab("seen", "https://docs.example"),
    tab("blank", ""),
    tab("other", "https://x", "w2"),
  ].map((session) => [session.id, session]),
);

describe("tabsOf", () => {
  it("orders the workspace's tabs by when they were shown, then newest first", () => {
    expect(tabsOf(sessions, { seen: 20, old: 10 }, "ws").map((t) => t.id)).toEqual(["seen", "old", "blank"]);
    expect(tabsOf(sessions, {}, "ws").map((t) => t.id)).toEqual(["blank", "seen", "old"]);
  });
});

describe("pickTab", () => {
  it("takes the named tab or the one shown last", () => {
    expect(pickTab(sessions, { old: 10 }, "ws").id).toBe("old");
    expect(pickTab(sessions, {}, "ws", "seen").id).toBe("seen");
  });

  it("refuses a tab of another workspace and a workspace without tabs", () => {
    expect(() => pickTab(sessions, {}, "ws", "other")).toThrow("No browser tab other");
    expect(() => pickTab(sessions, {}, "empty")).toThrow("No browser tab is open");
  });
});

describe("pickOpenTab", () => {
  it("prefers the named tab, then one at the address, then a blank one, else a new tab", () => {
    expect(pickOpenTab(sessions, {}, "ws", "https://docs.example", "old")?.id).toBe("old");
    expect(pickOpenTab(sessions, {}, "ws", "http://localhost:3000")?.id).toBe("old");
    expect(pickOpenTab(sessions, {}, "ws", "https://new.example")?.id).toBe("blank");
    expect(pickOpenTab(sessions, {}, "w2", "https://new.example")).toBeUndefined();
  });
});

describe("sameAddress", () => {
  it("ignores a trailing slash and the fragment, but never matches a blank page", () => {
    expect(sameAddress("http://a/x/#top", "http://a/x")).toBe(true);
    expect(sameAddress("http://a/x", "http://a/y")).toBe(false);
    expect(sameAddress("", "")).toBe(false);
  });
});

describe("agentUrl", () => {
  it("keeps full URLs and adds http for local hosts, https for others", () => {
    expect(agentUrl(" https://a.example/x ")).toBe("https://a.example/x");
    expect(agentUrl("about:blank")).toBe("about:blank");
    expect(agentUrl("localhost:3000/app")).toBe("http://localhost:3000/app");
    expect(agentUrl("127.0.0.1:8080")).toBe("http://127.0.0.1:8080");
    expect(agentUrl("app.localhost")).toBe("http://app.localhost");
    expect(agentUrl("[::1]:5173")).toBe("http://[::1]:5173");
    expect(agentUrl("example.com")).toBe("https://example.com");
  });

  it("refuses an empty value or text with spaces", () => {
    expect(() => agentUrl("")).toThrow("A URL");
    expect(() => agentUrl(undefined)).toThrow("A URL");
    expect(() => agentUrl("how to fix")).toThrow("A URL");
  });
});
