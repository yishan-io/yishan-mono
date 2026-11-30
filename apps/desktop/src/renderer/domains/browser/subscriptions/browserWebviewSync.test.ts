import { afterEach, describe, expect, it, vi } from "vitest";
import { browserSessionStore } from "../state/browserSessionStore";
import { startBrowserWebviewSync } from "./browserWebviewSync";

const mocks = vi.hoisted(() => ({ removeWebviewsForClosedTabs: vi.fn() }));

vi.mock("../runtime/webviewRegistry", () => ({ removeWebviewsForClosedTabs: mocks.removeWebviewsForClosedTabs }));

const initial = browserSessionStore.getState();

afterEach(() => {
  browserSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

describe("startBrowserWebviewSync", () => {
  it("keeps only the webviews of the sessions that are left when a session goes away", () => {
    const stop = startBrowserWebviewSync();
    const a = browserSessionStore.getState().open({ workspaceId: "w1", url: "https://a.example" });
    const b = browserSessionStore.getState().open({ workspaceId: "w1", url: "https://b.example" });
    mocks.removeWebviewsForClosedTabs.mockClear();

    browserSessionStore.getState().remove(a);

    expect(mocks.removeWebviewsForClosedTabs).toHaveBeenCalledWith(new Set([b]));
    stop();
  });

  it("also cleans up when a workspace's sessions are dropped", () => {
    const stop = startBrowserWebviewSync();
    browserSessionStore.getState().open({ workspaceId: "w1", url: "https://a.example" });
    mocks.removeWebviewsForClosedTabs.mockClear();

    browserSessionStore.getState().removeWorkspace("w1");

    expect(mocks.removeWebviewsForClosedTabs).toHaveBeenCalledWith(new Set());
    stop();
  });

  it("leaves webviews alone when only a page's own details change", () => {
    const stop = startBrowserWebviewSync();
    const id = browserSessionStore.getState().open({ workspaceId: "w1", url: "" });
    mocks.removeWebviewsForClosedTabs.mockClear();

    browserSessionStore.getState().setTitle(id, "Page");

    expect(mocks.removeWebviewsForClosedTabs).not.toHaveBeenCalled();
    stop();
  });

  it("stops following the store after teardown", () => {
    startBrowserWebviewSync()();

    browserSessionStore.getState().open({ workspaceId: "w1", url: "" });

    expect(mocks.removeWebviewsForClosedTabs).not.toHaveBeenCalled();
  });
});
