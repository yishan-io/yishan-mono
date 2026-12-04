// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceStore } from "../state/workspaceStore";
import { startClearSelectedUnread } from "./clearSelectedUnread";

const initialWorkspaceState = workspaceStore.getState();
const hasFocus = vi.spyOn(document, "hasFocus");
let stop = () => {};

function unread() {
  return Object.keys(workspaceStore.getState().unreadToneByWorkspaceId);
}

beforeEach(() => {
  hasFocus.mockReturnValue(true);
  workspaceStore.setState({ activeWorkspaceId: "w1" });
  stop = startClearSelectedUnread();
});

afterEach(() => {
  stop();
  workspaceStore.setState(initialWorkspaceState, true);
});

describe("startClearSelectedUnread", () => {
  it("clears a mark set on the selected workspace, and one on a workspace when it is selected", () => {
    workspaceStore.getState().markUnread("w1", "success");
    workspaceStore.getState().markUnread("w2", "error");
    expect(unread()).toEqual(["w2"]);

    workspaceStore.setState({ activeWorkspaceId: "w2" });
    expect(unread()).toEqual([]);
  });

  it("keeps the mark while the window is in the background, and clears it on focus", () => {
    hasFocus.mockReturnValue(false);
    workspaceStore.getState().markUnread("w1", "success");
    expect(unread()).toEqual(["w1"]);

    window.dispatchEvent(new Event("focus"));
    expect(unread()).toEqual([]);
  });

  it("does nothing once stopped", () => {
    stop();
    workspaceStore.getState().markUnread("w1", "success");
    window.dispatchEvent(new Event("focus"));
    expect(unread()).toEqual(["w1"]);
  });
});
