// @vitest-environment jsdom

import type { SidePanes } from "@renderer/app/contracts/sidePanes";
import { keybindingSettingsStore } from "@renderer/domains/preferences";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layoutStore } from "../../../state/layoutStore";
import { ShortcutsProvider, WorkspaceShortcutScope } from "./ShortcutsProvider";
import { useWorkspaceShortcuts } from "./useWorkspaceShortcuts";

vi.mock("@renderer/transport/host/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/events")>()),
  subscribeHostEvent: () => () => undefined,
}));

const initialLayout = layoutStore.getState();
const initialSelection = workspaceSelectionStore.getState();
const initialKeybindings = keybindingSettingsStore.getState();

function Probe(props: SidePanes) {
  useWorkspaceShortcuts(props);
  return null;
}

function tree(sidePanes: Partial<SidePanes>) {
  return (
    <MemoryRouter>
      <ShortcutsProvider>
        <WorkspaceShortcutScope>
          <Probe leftCollapsed={false} rightCollapsed={false} {...sidePanes} />
        </WorkspaceShortcutScope>
      </ShortcutsProvider>
    </MemoryRouter>
  );
}

function press(key: string) {
  fireEvent.keyDown(document.body, { key, code: `Key${key.toUpperCase()}`, ctrlKey: true });
  fireEvent.keyUp(document.body, { key, code: `Key${key.toUpperCase()}`, ctrlKey: true });
}

beforeEach(() => {
  workspaceSelectionStore.setState({ activeWorkspaceId: "w1" });
  keybindingSettingsStore.setState({
    customHotkeys: { "toggle-left-pane": "Control+B", "activate-changes-pane": "Control+G" } as never,
  });
});

afterEach(() => {
  cleanup();
  layoutStore.setState(initialLayout, true);
  workspaceSelectionStore.setState(initialSelection, true);
  keybindingSettingsStore.setState(initialKeybindings, true);
});

describe("useWorkspaceShortcuts", () => {
  it("does nothing for panes the window is too narrow for, and works again once it is wide", () => {
    const { rerender } = render(tree({}));
    press("b");
    press("g");
    expect(layoutStore.getState()).toEqual(initialLayout);

    const onToggleLeftPane = vi.fn();
    rerender(tree({ onToggleLeftPane, onToggleRightPane: vi.fn() }));
    press("b");
    press("g");
    expect(onToggleLeftPane).toHaveBeenCalledOnce();
    expect(layoutStore.getState().isRightPaneHiddenByWorkspaceId.w1).toBe(false);
    expect(layoutStore.getState().rightPaneTabByWorkspaceId.w1).toBe("changes");
  });
});
