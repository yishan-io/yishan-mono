// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserSessionStore } from "../state/browserSessionStore";
import { startBrowserSessionSync } from "./browserSessionSync";

const mocks = vi.hoisted(() => ({ removeWebviewsForClosedTabs: vi.fn() }));

vi.mock("../runtime/webviewRegistry", () => ({ removeWebviewsForClosedTabs: mocks.removeWebviewsForClosedTabs }));

const initial = browserSessionStore.getState();
const initialAuthState = sessionStore.getState();

afterEach(() => {
  browserSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

function workspace(id: string): WorkspaceRecord {
  return buildWorkspace({
    id,
    name: id,
    projectId: `repo-${id}`,
    sourceBranch: "main",
    branch: "main",
  });
}

const workspaceIds = () =>
  [...new Set(Object.values(browserSessionStore.getState().sessions).map((s) => s.workspaceId))].sort();

describe("startBrowserSessionSync workspaces", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    for (const [workspaceId, url] of [
      ["w1", "https://a.example"],
      ["w1", "https://b.example"],
      ["w2", "https://a.example"],
    ] as const) {
      browserSessionStore.getState().open({ workspaceId, url });
    }
    stop = startBrowserSessionSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    sessionStore.setState(initialAuthState, true);
    seedWorkspaces([]);
  });

  it("drops the browser sessions of a workspace that leaves the list within the same scope", () => {
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1"]);
    seedWorkspaces([]);
    expect(workspaceIds()).toEqual([]);
  });

  it("keeps sessions when the list only grows", () => {
    seedWorkspaces([workspace("w1"), workspace("w2"), workspace("w3")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("keeps sessions when another scope shows a different list", () => {
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    seedWorkspaces([workspace("w9")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("stops following the list after teardown", () => {
    stop();
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });
});

describe("startBrowserSessionSync webviews", () => {
  it("keeps only the webviews of the sessions that are left when a session goes away", () => {
    const stop = startBrowserSessionSync();
    const a = browserSessionStore.getState().open({ workspaceId: "w1", url: "https://a.example" });
    const b = browserSessionStore.getState().open({ workspaceId: "w1", url: "https://b.example" });
    mocks.removeWebviewsForClosedTabs.mockClear();

    browserSessionStore.getState().remove(a);

    expect(mocks.removeWebviewsForClosedTabs).toHaveBeenCalledWith(new Set([b]));
    stop();
  });

  it("also cleans up when a workspace's sessions are dropped", () => {
    const stop = startBrowserSessionSync();
    browserSessionStore.getState().open({ workspaceId: "w1", url: "https://a.example" });
    mocks.removeWebviewsForClosedTabs.mockClear();

    browserSessionStore.getState().removeWhere((session) => session.workspaceId === "w1");

    expect(mocks.removeWebviewsForClosedTabs).toHaveBeenCalledWith(new Set());
    stop();
  });

  it("leaves webviews alone when only a page's own details change", () => {
    const stop = startBrowserSessionSync();
    const id = browserSessionStore.getState().open({ workspaceId: "w1", url: "" });
    mocks.removeWebviewsForClosedTabs.mockClear();

    browserSessionStore.getState().setTitle(id, "Page");

    expect(mocks.removeWebviewsForClosedTabs).not.toHaveBeenCalled();
    stop();
  });

  it("stops following the store after teardown", () => {
    startBrowserSessionSync()();

    browserSessionStore.getState().open({ workspaceId: "w1", url: "" });

    expect(mocks.removeWebviewsForClosedTabs).not.toHaveBeenCalled();
  });
});

describe("startBrowserSessionSync events", () => {
  it("opens a browser page in the workspace when the daemon asks to open a URL", () => {
    const bus = createDaemonEventTestBus();
    const stop = startBrowserSessionSync(bus.subscribe);

    bus.emit("browser.url.open", { workspaceId: "w1", url: "http://localhost:3000", tabId: "t1", paneId: "p1" });

    expect(Object.values(browserSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "w1", url: "http://localhost:3000", shouldSelect: true },
    ]);
    stop();
  });

  it("stops listening after teardown", () => {
    const bus = createDaemonEventTestBus();
    startBrowserSessionSync(bus.subscribe)();

    bus.emit("browser.url.open", { workspaceId: "w1", url: "http://localhost:3000", tabId: "t1", paneId: "p1" });

    expect(bus.unsubscribed("browser.url.open")).toHaveBeenCalledTimes(1);
    expect(Object.keys(browserSessionStore.getState().sessions)).toEqual([]);
  });
});
