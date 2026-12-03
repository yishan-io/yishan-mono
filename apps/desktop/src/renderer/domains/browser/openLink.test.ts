import { displaySettingsStore } from "@renderer/domains/preferences";
import { workspaceStore } from "@renderer/domains/workspace";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openBrowser, openLink } from "./openLink";
import { browserSessionStore } from "./state/browserSessionStore";

const openUrl = vi.hoisted(() => vi.fn());
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({ apps: { openUrl } }),
}));

const initialSettings = displaySettingsStore.getState();
const initialSessions = browserSessionStore.getState();
const initialWorkspaceState = workspaceStore.getState();
const sessions = () => Object.values(browserSessionStore.getState().sessions);

afterEach(() => {
  openUrl.mockReset();
  displaySettingsStore.setState(initialSettings, true);
  browserSessionStore.setState(initialSessions, true);
  workspaceStore.setState(initialWorkspaceState, true);
});

describe("openBrowser", () => {
  it("opens a page in the given workspace and returns its key", () => {
    const key = openBrowser({ workspaceId: "w1", url: "https://a.example" });

    expect(sessions()).toMatchObject([{ id: key, workspaceId: "w1", url: "https://a.example", reveal: true }]);
  });

  it("opens a blank page when no URL is given", () => {
    openBrowser({ workspaceId: "w1" });

    expect(sessions()).toMatchObject([{ workspaceId: "w1", url: "" }]);
  });

  it("opens in the active workspace when none is given", () => {
    workspaceStore.setState({ activeWorkspaceId: "w9" });

    openBrowser({ url: "https://a.example" });

    expect(sessions()).toMatchObject([{ workspaceId: "w9" }]);
  });

  it("does nothing without a workspace to open in", () => {
    workspaceStore.setState({ activeWorkspaceId: "" });

    expect(openBrowser({ url: "https://a.example" })).toBeUndefined();
    expect(sessions()).toEqual([]);
  });

  it("shows the page that already has the URL, unless asked not to", () => {
    const first = openBrowser({ workspaceId: "w1", url: "https://a.example" });

    expect(openBrowser({ workspaceId: "w1", url: "https://a.example" })).toBe(first);
    expect(openBrowser({ workspaceId: "w1", url: "https://a.example", reuseExisting: false })).not.toBe(first);
    expect(sessions()).toHaveLength(2);
  });
});

describe("openLink", () => {
  it("opens a web link in a tab when the user prefers that", async () => {
    displaySettingsStore.setState({ linkTarget: "built-in" });
    workspaceStore.setState({ activeWorkspaceId: "w1" });

    expect(await openLink({ url: "https://a.example" })).toEqual({ opened: true });
    expect(sessions()).toMatchObject([{ workspaceId: "w1", url: "https://a.example" }]);
    expect(openUrl).not.toHaveBeenCalled();
  });

  it.each([
    ["the user prefers the OS browser", "external", "w1", "https://a.example"],
    ["the link is not a web link", "built-in", "w1", "mailto:a@b.example"],
    ["no workspace is active", "built-in", "", "https://a.example"],
  ] as const)("opens in the OS when %s", async (_name, linkTarget, activeWorkspaceId, url) => {
    displaySettingsStore.setState({ linkTarget });
    workspaceStore.setState({ activeWorkspaceId });
    openUrl.mockResolvedValue({ opened: true });

    expect(await openLink({ url })).toEqual({ opened: true });
    expect(openUrl).toHaveBeenCalledWith({ url });
    expect(sessions()).toEqual([]);
  });

  it("tells why a link did not open", async () => {
    displaySettingsStore.setState({ linkTarget: "external" });
    openUrl.mockResolvedValueOnce({ opened: false, reason: "invalid-url" });
    expect(await openLink({ url: "x" })).toEqual({ opened: false, reason: "invalid-url" });

    openUrl.mockRejectedValueOnce(new Error("gone"));
    expect(await openLink({ url: "x" })).toEqual({ opened: false, reason: "open-failed" });
  });
});
