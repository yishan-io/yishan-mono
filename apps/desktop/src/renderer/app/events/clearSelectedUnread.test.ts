// @vitest-environment jsdom

import { chatStore } from "@renderer/domains/agent";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startClearSelectedUnread } from "./clearSelectedUnread";

const initialSelection = workspaceSelectionStore.getState();
const initialChat = chatStore.getState();
const hasFocus = vi.spyOn(document, "hasFocus");
let stop = () => {};

function unread() {
  return Object.keys(chatStore.getState().workspaceUnreadToneByWorkspaceId);
}

beforeEach(() => {
  hasFocus.mockReturnValue(true);
  workspaceSelectionStore.setState({ activeWorkspaceId: "w1" });
  stop = startClearSelectedUnread();
});

afterEach(() => {
  stop();
  workspaceSelectionStore.setState(initialSelection, true);
  chatStore.setState(initialChat, true);
});

describe("startClearSelectedUnread", () => {
  it("clears a mark set on the selected workspace, and one on a workspace when it is selected", () => {
    chatStore.getState().recordWorkspaceUnreadNotification("w1", "success");
    chatStore.getState().recordWorkspaceUnreadNotification("w2", "error");
    expect(unread()).toEqual(["w2"]);

    workspaceSelectionStore.setState({ activeWorkspaceId: "w2" });
    expect(unread()).toEqual([]);
  });

  it("keeps the mark while the window is in the background, and clears it on focus", () => {
    hasFocus.mockReturnValue(false);
    chatStore.getState().recordWorkspaceUnreadNotification("w1", "success");
    expect(unread()).toEqual(["w1"]);

    window.dispatchEvent(new Event("focus"));
    expect(unread()).toEqual([]);
  });

  it("does nothing once stopped", () => {
    stop();
    chatStore.getState().recordWorkspaceUnreadNotification("w1", "success");
    window.dispatchEvent(new Event("focus"));
    expect(unread()).toEqual(["w1"]);
  });
});
