// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcuts } from "./useShortcuts";

const mocks = vi.hoisted(() => ({
  getShortcutDefinitions: vi.fn(),
  tabStoreState: {
    tabs: [
      {
        id: "tab-1",
        workspaceId: "workspace-1",
        title: "Tab 1",
        pinned: false,
        kind: "session",
        data: {},
      },
    ],
    selectedWorkspaceId: "workspace-1",
    selectedTabId: "tab-1",
    selectedTabIdByWorkspaceId: {},
    getWorkspaceTabs: vi.fn(() => [
      { id: "tab-1", workspaceId: "workspace-1", title: "Tab 1", pinned: false, kind: "session", data: {} },
    ]),
    setSelectedWorkspaceId: vi.fn(),
    selectTab: vi.fn(),
    retainWorkspaceTabs: vi.fn(() => []),
    createTab: vi.fn(async () => undefined),
    resolveSessionTab: vi.fn(),
    failSessionTabInit: vi.fn(),
    openTab: vi.fn(),
    closeTab: vi.fn(),
    closeOtherTabs: vi.fn(),
    closeAllTabs: vi.fn(),
    toggleTabPinned: vi.fn(),
    reorderTab: vi.fn(),
    renameTab: vi.fn(),
    updateFileTabContent: vi.fn(),
    markFileTabSaved: vi.fn(),
    refreshFileTabFromDisk: vi.fn(),
    refreshDiffTabContent: vi.fn(),
  },
  commandHandlers: {
    createTab: vi.fn(),
    closeTab: vi.fn(),
    openTab: vi.fn(),
    selectTab: vi.fn(),
  },
}));

vi.mock("../../shortcuts/keybindings", () => ({
  getShortcutDefinitions: mocks.getShortcutDefinitions,
}));

vi.mock("../../domains/workbench/state/tabStore", () => ({
  tabStore: (selector: (state: typeof mocks.tabStoreState) => unknown) => selector(mocks.tabStoreState),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

function HookHarness() {
  useShortcuts();
  return null;
}

describe("useShortcuts", () => {
  beforeEach(() => {
    Object.defineProperty(window, "desktop", {
      value: { platform: "darwin", getPathForFile: vi.fn() },
      writable: true,
      configurable: true,
    });
    mocks.getShortcutDefinitions.mockReset();
    mocks.getShortcutDefinitions.mockReturnValue([
      {
        id: "open-keybindings",
        descriptionKey: "keybindingOpenKeybindings",
        scope: "global",
        keys: "ctrl+/,command+/",
        run: vi.fn(),
      },
    ]);
  });

  afterEach(() => {
    mocks.tabStoreState.selectedTabId = "tab-1";
    vi.clearAllMocks();
  });

  it("registers centralized keydown listener and runs matching shortcut", () => {
    const run = vi.fn();
    mocks.getShortcutDefinitions.mockReturnValue([
      {
        id: "open-keybindings",
        descriptionKey: "keybindingOpenKeybindings",
        scope: "global",
        keys: "ctrl+/,command+/",
        run,
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <HookHarness />
      </MemoryRouter>,
    );

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", metaKey: true }));

    expect(run).toHaveBeenCalledTimes(1);
  });

  it("uses latest route/store context in keydown handler", () => {
    const run = vi.fn();
    mocks.getShortcutDefinitions.mockReturnValue([
      {
        id: "open-keybindings",
        descriptionKey: "keybindingOpenKeybindings",
        scope: "global",
        keys: "ctrl+/,command+/",
        run,
      },
    ]);

    const { rerender } = render(
      <MemoryRouter initialEntries={["/"]}>
        <HookHarness />
      </MemoryRouter>,
    );

    mocks.tabStoreState.selectedTabId = "tab-2";
    rerender(
      <MemoryRouter initialEntries={["/"]}>
        <HookHarness />
      </MemoryRouter>,
    );

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", metaKey: true }));

    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        tabStoreState: expect.objectContaining({
          selectedTabId: "tab-2",
        }),
      }),
    );
  });

  it("cleans up keydown listener on unmount", () => {
    const run = vi.fn();
    mocks.getShortcutDefinitions.mockReturnValue([
      {
        id: "open-keybindings",
        descriptionKey: "keybindingOpenKeybindings",
        scope: "global",
        keys: "ctrl+/,command+/",
        run,
      },
    ]);

    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <HookHarness />
      </MemoryRouter>,
    );

    unmount();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", metaKey: true }));

    expect(run).not.toHaveBeenCalled();
  });
});
