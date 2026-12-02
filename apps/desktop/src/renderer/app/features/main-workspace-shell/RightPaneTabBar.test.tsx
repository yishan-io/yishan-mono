// @vitest-environment jsdom

import { WorkspacePaneVisibilityProvider } from "@renderer/app/contracts/paneVisibility";
import { layoutStore } from "@renderer/app/state/layoutStore";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RightPaneTabBar } from "./RightPaneTabBar";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@renderer/platform/platform", () => ({ getRendererPlatform: () => "darwin" }));
vi.mock("../../registry/rightPanels", async () => {
  const { availableRightPanels } =
    await vi.importActual<typeof import("../../registry/rightPanels")>("../../registry/rightPanels");
  const panel = (id: string, requiresGit: boolean) => ({ id, labelKey: id, requiresGit, icon: () => null });
  return { availableRightPanels, rightPanels: [panel("files", false), panel("changes", true)] };
});

const onToggleRightPane = vi.fn();
const showRightPane = vi.fn();

function renderBar({ rightCollapsed = false, gitCapable = true } = {}) {
  render(
    <WorkspacePaneVisibilityProvider value={{ leftCollapsed: false, rightCollapsed, onToggleRightPane, showRightPane }}>
      <RightPaneTabBar workspaceId="w1" gitCapable={gitCapable} />
    </WorkspacePaneVisibilityProvider>,
  );
}

function getStoredTab() {
  return layoutStore.getState().rightPaneTabByWorkspaceId.w1;
}

beforeEach(() => layoutStore.setState({ rightPaneTabByWorkspaceId: { w1: "files" } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  layoutStore.setState({ rightPaneTabByWorkspaceId: {} });
});

describe("RightPaneTabBar", () => {
  it("shows git panels only for git workspaces", () => {
    renderBar();
    expect(screen.getByRole("button", { name: "files" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "changes" })).toBeTruthy();
    cleanup();

    renderBar({ gitCapable: false });
    expect(screen.queryByRole("button", { name: "changes" })).toBeNull();
  });

  it.each(["files", "changes"])("opens the collapsed right pane on %s", (tab) => {
    renderBar({ rightCollapsed: true });

    fireEvent.click(screen.getByRole("button", { name: tab }));

    expect(getStoredTab()).toBe(tab);
    expect(showRightPane).toHaveBeenCalledOnce();
    expect(onToggleRightPane).not.toHaveBeenCalled();
  });

  it("collapses the right pane from the open tab", () => {
    renderBar();

    fireEvent.click(screen.getByRole("button", { name: "files" }));

    expect(onToggleRightPane).toHaveBeenCalledOnce();
  });

  it("switches to another tab without collapsing", () => {
    renderBar();

    fireEvent.click(screen.getByRole("button", { name: "changes" }));

    expect(getStoredTab()).toBe("changes");
    expect(onToggleRightPane).not.toHaveBeenCalled();
  });
});
