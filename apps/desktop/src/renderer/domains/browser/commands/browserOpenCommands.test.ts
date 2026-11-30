import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { afterEach, describe, expect, it } from "vitest";
import { browserSessionStore } from "../state/browserSessionStore";
import { openBrowser } from "./browserOpenCommands";

const initialSessions = browserSessionStore.getState();
const initialSelection = workspaceSelectionStore.getState();
const sessions = () => Object.values(browserSessionStore.getState().sessions);

afterEach(() => {
  browserSessionStore.setState(initialSessions, true);
  workspaceSelectionStore.setState(initialSelection, true);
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
    workspaceSelectionStore.setState({ activeWorkspaceId: "w9" });

    openBrowser({ url: "https://a.example" });

    expect(sessions()).toMatchObject([{ workspaceId: "w9" }]);
  });

  it("does nothing without a workspace to open in", () => {
    workspaceSelectionStore.setState({ activeWorkspaceId: "" });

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
