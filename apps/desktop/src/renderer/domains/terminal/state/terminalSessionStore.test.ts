import { afterEach, describe, expect, it } from "vitest";
import { findSessionByDaemonId, terminalSessionStore } from "./terminalSessionStore";

const initialState = terminalSessionStore.getState();
const store = () => terminalSessionStore.getState();

afterEach(() => {
  terminalSessionStore.setState(initialState, true);
});

describe("terminalSessionStore", () => {
  it("opens a revealed session with a new id and the default title", () => {
    const id = store().open({ workspaceId: "workspace-1", title: "  ", launchCommand: "codex", agentKind: "codex" });
    const other = store().open({ workspaceId: "workspace-1", title: " Logs " });

    expect(id).not.toBe(other);
    expect(store().sessions[id]).toEqual({
      id,
      workspaceId: "workspace-1",
      title: "Terminal",
      launchCommand: "codex",
      agentKind: "codex",
      reveal: true,
    });
    expect(store().sessions[other]?.title).toBe("Logs");
  });

  it("adds, updates and removes sessions", () => {
    store().add({ id: "a", workspaceId: "w1", title: "A" });
    store().update("a", { title: "B", daemonSessionId: "d1" });
    store().update("missing", { title: "x" });

    expect(store().sessions).toEqual({ a: { id: "a", workspaceId: "w1", title: "B", daemonSessionId: "d1" } });

    store().setViewed("a", true);
    store().remove("a");
    expect(store().sessions).toEqual({});
    expect(store().viewedSessionIds).toEqual({});
  });

  it("removes every session of the given workspaces", () => {
    store().add({ id: "a", workspaceId: "w1", title: "A" });
    store().add({ id: "b", workspaceId: "w2", title: "B" });
    store().add({ id: "c", workspaceId: "w3", title: "C" });
    store().setViewed("a", true);
    store().setViewed("c", true);

    store().removeWorkspaces(["w1", "w2"]);

    expect(Object.keys(store().sessions)).toEqual(["c"]);
    expect(store().viewedSessionIds).toEqual({ c: true });
  });

  it("tracks which sessions are viewed", () => {
    store().setViewed("a", true);
    store().setViewed("b", true);
    store().setViewed("a", false);

    expect(store().viewedSessionIds).toEqual({ b: true });
  });

  it("finds a session by its daemon session id", () => {
    store().add({ id: "a", workspaceId: "w1", title: "A", daemonSessionId: "d1" });
    store().add({ id: "b", workspaceId: "w1", title: "B" });

    expect(findSessionByDaemonId("d1")?.id).toBe("a");
    expect(findSessionByDaemonId("nope")).toBeUndefined();
  });
});
