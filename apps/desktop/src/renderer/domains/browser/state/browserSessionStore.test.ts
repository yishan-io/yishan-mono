import { afterEach, describe, expect, it, vi } from "vitest";
import { browserSessionStore } from "./browserSessionStore";

const initial = browserSessionStore.getState();
const sessions = () => Object.values(browserSessionStore.getState().sessions);
const open = (url: string, overrides: { workspaceId?: string; reuseExisting?: boolean } = {}) =>
  browserSessionStore.getState().open({ workspaceId: "w1", url, ...overrides });

afterEach(() => {
  browserSessionStore.setState(initial, true);
});

describe("browserSessionStore", () => {
  describe("open", () => {
    it("creates a session with a generated id, the default title and a reveal request", () => {
      const id = open(" https://a.example ");

      expect(browserSessionStore.getState().sessions[id]).toEqual({
        id,
        workspaceId: "w1",
        url: "https://a.example",
        title: "Browser",
        shouldSelect: true,
      });
    });

    it("shows the workspace's page that already has the URL instead of opening another", () => {
      const first = open("https://a.example");
      browserSessionStore.getState().clearReveal(first);

      const second = open("https://a.example");

      expect(second).toBe(first);
      expect(sessions()).toHaveLength(1);
      expect(sessions()[0]?.shouldSelect).toBe(true);
    });

    it("shows an existing blank page when a blank one is opened again", () => {
      const first = open("");

      expect(open("")).toBe(first);
      expect(sessions()).toHaveLength(1);
    });

    it("opens a separate page for the same URL in another workspace", () => {
      const first = open("https://a.example");

      expect(open("https://a.example", { workspaceId: "w2" })).not.toBe(first);
      expect(sessions()).toHaveLength(2);
    });

    it("opens a second page for the same URL when reuse is off", () => {
      const first = open("");

      expect(open("", { reuseExisting: false })).not.toBe(first);
      expect(sessions()).toHaveLength(2);
    });

    it("compares against where the page is now, not where it started", () => {
      const id = open("https://a.example");
      browserSessionStore.getState().setUrl(id, "https://b.example");

      expect(open("https://a.example")).not.toBe(id);
      expect(open("https://b.example")).toBe(id);
    });
  });

  describe("page updates", () => {
    it("takes the URL, title and favicon the webview reports", () => {
      const id = open("");

      browserSessionStore.getState().setUrl(id, "https://a.example/x");
      browserSessionStore.getState().setTitle(id, "Page A");
      browserSessionStore.getState().setFaviconUrl(id, " https://a.example/icon.png ");

      expect(browserSessionStore.getState().sessions[id]).toMatchObject({
        url: "https://a.example/x",
        title: "Page A",
        faviconUrl: "https://a.example/icon.png",
      });
    });

    it("clears the favicon for an undefined or blank value", () => {
      const id = open("");
      browserSessionStore.getState().setFaviconUrl(id, "https://a.example/icon.png");

      browserSessionStore.getState().setFaviconUrl(id, undefined);
      expect(browserSessionStore.getState().sessions[id]?.faviconUrl).toBeUndefined();

      browserSessionStore.getState().setFaviconUrl(id, "https://a.example/icon.png");
      browserSessionStore.getState().setFaviconUrl(id, "  ");
      expect(browserSessionStore.getState().sessions[id]?.faviconUrl).toBeUndefined();
    });

    it("does not notify subscribers when a value does not change", () => {
      const id = open("https://a.example");
      let notified = 0;
      const stop = browserSessionStore.subscribe(() => {
        notified += 1;
      });

      browserSessionStore.getState().setUrl(id, "https://a.example");
      browserSessionStore.getState().setTitle(id, "Browser");
      browserSessionStore.getState().setFaviconUrl(id, undefined);

      stop();
      expect(notified).toBe(0);
    });

    it("ignores updates for a session that is gone", () => {
      browserSessionStore.getState().setUrl("ghost", "https://a.example");
      browserSessionStore.getState().setTitle("ghost", "x");

      expect(sessions()).toEqual([]);
    });
  });

  it("drops the reveal request", () => {
    const id = open("");

    browserSessionStore.getState().clearReveal(id);

    expect(browserSessionStore.getState().sessions[id]?.shouldSelect).toBe(false);
  });

  it("removes one session or those that match", () => {
    const a = open("https://a.example");
    open("https://b.example");
    open("https://c.example", { workspaceId: "w2" });

    browserSessionStore.getState().remove(a);
    expect(sessions().map((session) => session.url)).toEqual(["https://b.example", "https://c.example"]);

    browserSessionStore.getState().removeWhere((session) => session.workspaceId === "w1");
    expect(sessions().map((session) => session.url)).toEqual(["https://c.example"]);
  });

  it("reveals a page, records when it was shown and forgets that when it closes", () => {
    vi.useFakeTimers({ now: 5000 });
    const id = open("https://a.example");
    browserSessionStore.getState().clearReveal(id);
    browserSessionStore.getState().reveal(id);
    browserSessionStore.getState().markShown(id);
    browserSessionStore.getState().markShown("missing");

    expect(browserSessionStore.getState().sessions[id]?.shouldSelect).toBe(true);
    expect(browserSessionStore.getState().lastShownAt).toEqual({ [id]: 5000 });
    browserSessionStore.getState().removeWhere(() => true);
    expect(browserSessionStore.getState().lastShownAt).toEqual({});
    vi.useRealTimers();
  });

  it("holds a navigation request until the view takes it", () => {
    const id = open("https://a.example");
    browserSessionStore.getState().requestNavigation(id, "http://localhost:3000");
    expect(browserSessionStore.getState().sessions[id]?.navigateTo).toBe("http://localhost:3000");

    browserSessionStore.getState().clearNavigation(id);
    expect(browserSessionStore.getState().sessions[id]?.navigateTo).toBeUndefined();
  });
});
