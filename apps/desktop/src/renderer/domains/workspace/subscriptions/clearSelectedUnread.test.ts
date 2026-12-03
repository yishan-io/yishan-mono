// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { workspaceStatusStore } from "../state/workspaceStatusStore";
import { startClearSelectedUnread } from "./clearSelectedUnread";

const initialSelection = workspaceSelectionStore.getState();
const initialStatusState = workspaceStatusStore.getState();
const hasFocus = vi.spyOn(document, "hasFocus");
let stop = () => {};

function unread() {
  return Object.keys(workspaceStatusStore.getState().unreadToneByWorkspaceId);
}

beforeEach(() => {
  hasFocus.mockReturnValue(true);
  workspaceSelectionStore.setState({ activeWorkspaceId: "w1" });
  stop = startClearSelectedUnread();
});

afterEach(() => {
  stop();
  workspaceSelectionStore.setState(initialSelection, true);
  workspaceStatusStore.setState(initialStatusState, true);
});

describe("startClearSelectedUnread", () => {
  it("clears a mark set on the selected workspace, and one on a workspace when it is selected", () => {
    workspaceStatusStore.getState().markUnread("w1", "success");
    workspaceStatusStore.getState().markUnread("w2", "error");
    expect(unread()).toEqual(["w2"]);

    workspaceSelectionStore.setState({ activeWorkspaceId: "w2" });
    expect(unread()).toEqual([]);
  });

  it("keeps the mark while the window is in the background, and clears it on focus", () => {
    hasFocus.mockReturnValue(false);
    workspaceStatusStore.getState().markUnread("w1", "success");
    expect(unread()).toEqual(["w1"]);

    window.dispatchEvent(new Event("focus"));
    expect(unread()).toEqual([]);
  });

  it("does nothing once stopped", () => {
    stop();
    workspaceStatusStore.getState().markUnread("w1", "success");
    window.dispatchEvent(new Event("focus"));
    expect(unread()).toEqual(["w1"]);
  });
});
