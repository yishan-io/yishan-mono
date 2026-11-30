// @vitest-environment jsdom

import type { TabKindDefinition, TabSession } from "@renderer/app/contracts/tabs";
import { getTabFocusRequest, splitPaneStore, tabStore } from "@renderer/domains/workbench";
import { __resetTabFocusIntentForTests } from "@renderer/domains/workbench/runtime/tabFocusIntent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTabSessionSync } from "./tabSessionSync";

const initialTabs = tabStore.getState();
const initialPanes = splitPaneStore.getState();

/** A fake terminal kind over an in-memory session list. */
function createKind(kindName = "terminal") {
  let sessions: TabSession[] = [];
  const listeners = new Set<() => void>();
  const onRevealed = vi.fn();
  const def: TabKindDefinition = {
    kind: kindName,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSessions: () => sessions,
    render: () => null,
    onClose: vi.fn(),
    onRevealed,
  };
  return {
    def,
    onRevealed,
    set(next: TabSession[]) {
      sessions = next;
      for (const listener of [...listeners]) listener();
    },
    listenerCount: () => listeners.size,
  };
}

const session = (key: string, overrides: Partial<TabSession> = {}): TabSession => ({
  key,
  workspaceId: "workspace-1",
  title: `Title ${key}`,
  ...overrides,
});
const tabs = () => tabStore.getState().tabs;

describe("startTabSessionSync", () => {
  let frame: FrameRequestCallback | undefined;
  let stop = () => {};

  beforeEach(() => {
    frame = undefined;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    tabStore.setState({ tabs: [], selectedTabId: "", selectedTabIdByWorkspaceId: {} });
  });

  afterEach(() => {
    stop();
    tabStore.setState(initialTabs, true);
    splitPaneStore.setState(initialPanes, true);
    __resetTabFocusIntentForTests();
    vi.unstubAllGlobals();
  });

  it("adds one tab per session, including sessions that exist at start", () => {
    const kind = createKind();
    kind.set([session("a")]);
    stop = startTabSessionSync([kind.def]);

    kind.set([session("a"), session("b", { workspaceId: "workspace-2" })]);

    expect(tabs()).toMatchObject([
      { id: "a", kind: "terminal", workspaceId: "workspace-1", title: "Title a", pinned: false },
      { id: "b", kind: "terminal", workspaceId: "workspace-2", title: "Title b" },
    ]);
  });

  it("does not select a session that is not asked to reveal", () => {
    const kind = createKind();
    stop = startTabSessionSync([kind.def]);

    kind.set([session("a")]);

    expect(tabStore.getState().selectedTabId).toBe("");
    expect(kind.onRevealed).not.toHaveBeenCalled();
  });

  it("selects a revealed session, drops its reveal request and requests focus on the next frame", () => {
    const kind = createKind();
    stop = startTabSessionSync([kind.def]);

    kind.set([session("a", { reveal: true })]);

    expect(tabStore.getState().selectedTabId).toBe("a");
    expect(kind.onRevealed).toHaveBeenCalledWith("a");
    expect(getTabFocusRequest("a")).toBeUndefined();
    frame?.(0);
    expect(getTabFocusRequest("a")).toEqual({ target: "terminal", kind: "auto" });
  });

  it("focuses the composer of a revealed agent chat but nothing in a read-only sub-agent view", () => {
    const chat = createKind("agent-chat");
    const subagent = createKind("agent-subagent");
    stop = startTabSessionSync([chat.def, subagent.def]);

    chat.set([session("chat", { reveal: true })]);
    frame?.(0);
    expect(getTabFocusRequest("chat")).toEqual({ target: "agent-composer", kind: "auto" });
    expect(tabs().find((tab) => tab.id === "chat")).toMatchObject({ kind: "agent-chat", data: {} });

    chat.set([session("chat")]);
    frame = undefined;
    subagent.set([session("child", { reveal: true })]);
    expect(tabStore.getState().selectedTabId).toBe("child");
    expect(frame).toBeUndefined();
    expect(getTabFocusRequest("child")).toBeUndefined();
    expect(tabs().find((tab) => tab.id === "child")).toMatchObject({ kind: "agent-subagent" });
  });

  it("reveals a session that is already shown when it asks to reveal again", () => {
    const kind = createKind("agent-chat");
    stop = startTabSessionSync([kind.def]);
    kind.set([session("a"), session("b")]);
    tabStore.getState().selectTab("b");

    kind.set([session("a", { reveal: true }), session("b")]);

    expect(tabStore.getState().selectedTabId).toBe("a");
    expect(kind.onRevealed).toHaveBeenCalledWith("a");
    expect(tabs()).toHaveLength(2);
  });

  it("closes tabs whose session is gone and leaves tabs of other kinds alone", () => {
    const kind = createKind();
    stop = startTabSessionSync([kind.def]);
    kind.set([session("a"), session("b")]);
    tabStore.getState().addTab({
      id: "browser-1",
      workspaceId: "workspace-1",
      title: "Browser",
      pinned: false,
      kind: "browser",
      data: { url: "" },
    });

    kind.set([session("b")]);

    expect(tabs().map((tab) => tab.id)).toEqual(["b", "browser-1"]);
  });

  it("closes a tab for a session that was not there when it started (orphan tab)", () => {
    const kind = createKind();
    tabStore.getState().addTab({
      id: "orphan",
      workspaceId: "workspace-1",
      title: "Orphan",
      pinned: false,
      kind: "terminal",
      data: { title: "Orphan" },
    });

    stop = startTabSessionSync([kind.def]);

    expect(tabs()).toEqual([]);
  });

  it("brings back a tab that other code removed while its session lives", () => {
    const kind = createKind();
    stop = startTabSessionSync([kind.def]);
    kind.set([session("a")]);

    tabStore.setState({ tabs: [] });

    expect(tabs().map((tab) => tab.id)).toEqual(["a"]);
  });

  it("updates the tab title and agent kind when the session changes", () => {
    const kind = createKind();
    stop = startTabSessionSync([kind.def]);
    kind.set([session("a")]);

    kind.set([session("a", { title: "Renamed", icon: "codex" })]);

    expect(tabs()).toHaveLength(1);
    expect(tabs()[0]).toMatchObject({ id: "a", title: "Renamed", data: { agentKind: "codex" } });
  });

  it("stops following sessions after teardown", () => {
    const kind = createKind();
    stop = startTabSessionSync([kind.def]);
    stop();

    expect(kind.listenerCount()).toBe(0);
    kind.set([session("a")]);
    expect(tabs()).toEqual([]);
  });

  it("shows the modified and preview marks of a session and follows their changes", () => {
    const kind = createKind("file");
    stop = startTabSessionSync([kind.def]);

    kind.set([session("a", { preview: true })]);
    expect(tabs()[0]).toMatchObject({ id: "a", kind: "file", data: {}, preview: true });

    kind.set([session("a", { preview: false, modified: true })]);
    expect(tabs()[0]).toMatchObject({ modified: true, preview: false });
  });

  describe("a session that replaces another", () => {
    function seedPane(ids: string[]) {
      for (const id of ids) splitPaneStore.getState().registerTabInPane("workspace-1", id, "root-pane");
    }

    it("puts its tab where the replaced tab was and closes the replaced tab", () => {
      const kind = createKind("file");
      stop = startTabSessionSync([kind.def]);
      kind.set([session("a"), session("old", { preview: true }), session("c")]);
      seedPane(["a", "old", "c"]);

      kind.set([session("a"), session("new", { preview: true, reveal: true, replaces: "old" }), session("c")]);

      expect(tabs().map((tab) => tab.id)).toEqual(["a", "c", "new"]);
      const pane = splitPaneStore.getState().getPaneForTab("workspace-1", "new");
      expect(pane?.tabIds).toEqual(["a", "new", "old", "c"]);
      expect(tabStore.getState().selectedTabId).toBe("new");
    });

    it("keeps the pinned state and the selection of the replaced tab without revealing", () => {
      const kind = createKind("file");
      stop = startTabSessionSync([kind.def]);
      kind.set([session("old"), session("other")]);
      seedPane(["old", "other"]);
      tabStore.getState().toggleTabPinned("old");
      tabStore.getState().selectTab("old");

      kind.set([session("new", { replaces: "old" }), session("other")]);

      expect(tabs().find((tab) => tab.id === "new")).toMatchObject({ pinned: true });
      expect(tabStore.getState().selectedTabId).toBe("new");
      expect(tabs().some((tab) => tab.id === "old")).toBe(false);
    });

    it("does not select its tab when the replaced tab was not shown and it does not reveal", () => {
      const kind = createKind("file");
      stop = startTabSessionSync([kind.def]);
      kind.set([session("shown"), session("old")]);
      seedPane(["shown", "old"]);
      splitPaneStore.getState().selectTab("workspace-1", "root-pane", "shown");
      tabStore.getState().selectTab("shown");

      kind.set([session("shown"), session("new", { replaces: "old" })]);

      expect(tabStore.getState().selectedTabId).toBe("shown");
      expect(splitPaneStore.getState().getPaneForTab("workspace-1", "new")?.selectedTabId).toBe("shown");
    });

    it("adds its tab as usual when the replaced tab is gone", () => {
      const kind = createKind("file");
      stop = startTabSessionSync([kind.def]);

      kind.set([session("new", { replaces: "missing" })]);

      expect(tabs().map((tab) => tab.id)).toEqual(["new"]);
    });
  });
});
