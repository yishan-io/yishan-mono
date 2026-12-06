import { afterEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "./agentSessionStore";

const initialState = agentSessionStore.getState();
const store = () => agentSessionStore.getState();

afterEach(() => {
  agentSessionStore.setState(initialState, true);
});

describe("agentSessionStore", () => {
  it("opens a new chat as a revealed fresh session under a new id with the default title", () => {
    const id = store().open({ workspaceId: "workspace-1", cwd: "/tmp/a", title: "  " });
    const other = store().open({ workspaceId: "workspace-1", cwd: "/tmp/a", title: " Review " });

    expect(id).not.toBe(other);
    expect(store().sessions[id]).toEqual({
      id,
      workspaceId: "workspace-1",
      cwd: "/tmp/a",
      title: "Agent Chat",
      view: "full",
      status: "live",
      fresh: true,
      shouldSelect: true,
    });
    expect(store().sessions[other]?.title).toBe("Review");
  });

  it("opens an existing Pi session under its own id, resuming it instead of starting fresh", () => {
    const id = store().open({ workspaceId: "w1", cwd: "/tmp/a", title: "History", sessionId: "pi-1" });

    expect(id).toBe("pi-1");
    expect(store().sessions["pi-1"]).toMatchObject({ id: "pi-1", title: "History", view: "full", shouldSelect: true });
    expect(store().sessions["pi-1"]?.fresh).toBeUndefined();
  });

  it("only reveals a session that is already shown", () => {
    store().open({ workspaceId: "w1", cwd: "/tmp/a", title: "First", sessionId: "pi-1" });
    store().update("pi-1", { shouldSelect: false });

    const id = store().open({ workspaceId: "w2", cwd: "/tmp/b", title: "Second", sessionId: "pi-1" });

    expect(id).toBe("pi-1");
    expect(Object.keys(store().sessions)).toEqual(["pi-1"]);
    expect(store().sessions["pi-1"]).toMatchObject({ workspaceId: "w1", title: "First", shouldSelect: true });
  });

  it("opens a sub-agent view of a child session with its parent", () => {
    store().open({
      workspaceId: "w1",
      cwd: "/tmp/a",
      title: "Builder",
      sessionId: "child-1",
      view: "subagent",
      parentSessionId: "parent-1",
    });

    expect(store().sessions["child-1"]).toMatchObject({ view: "subagent", parentSessionId: "parent-1" });
  });

  it("adds, updates and removes sessions", () => {
    store().add({ id: "a", workspaceId: "w1", cwd: "/a", title: "A", view: "full", status: "live" });
    store().update("a", { title: "B", status: "ended" });
    store().update("missing", { title: "x" });

    expect(store().sessions).toEqual({
      a: { id: "a", workspaceId: "w1", cwd: "/a", title: "B", view: "full", status: "ended" },
    });

    store().setViewed("a", true);
    store().remove("a");
    expect(store().sessions).toEqual({});
    expect(store().viewedSessionIds).toEqual({});
  });

  it("tracks which sessions are viewed", () => {
    store().setViewed("a", true);
    store().setViewed("b", true);
    store().setViewed("a", false);

    expect(store().viewedSessionIds).toEqual({ b: true });
  });

  it("records when a shown session was last on screen and forgets it when removed", () => {
    vi.useFakeTimers({ now: 1000 });
    store().add({ id: "a", workspaceId: "w1", cwd: "/a", title: "A", view: "full", status: "live" });
    store().setViewed("a", true);
    vi.setSystemTime(2000);
    store().setViewed("a", false);
    store().setViewed("gone", true);

    expect(store().lastViewedAt).toEqual({ a: 2000 });
    store().remove("a");
    expect(store().lastViewedAt).toEqual({});
    vi.useRealTimers();
  });
});
