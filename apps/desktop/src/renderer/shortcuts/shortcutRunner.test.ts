// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { getShortcutDefinitions } from "./keybindings";
import { processShortcuts } from "./shortcutRunner";
import type { ShortContext } from "./types";

function createShortcutContext(input: Partial<ShortContext> = {}): ShortContext {
  return {
    pathname: "/",
    isWorkspaceRoute: true,
    isPopupOpen: false,
    tabStoreState: {
      tabs: [],
      selectedTabId: "tab-1",
      selectedTabIdByWorkspaceId: {},
      getWorkspaceTabs: vi.fn(() => []),
      resolveTabForWorkspace: vi.fn(),
      selectTab: vi.fn(),
      retainWorkspaceTabs: vi.fn(() => []),
      createTab: vi.fn(async () => undefined),
      resolveSessionTab: vi.fn(),
      failSessionTabInit: vi.fn(),
      openTab: vi.fn(),
      addTab: vi.fn(),
      setTabProjection: vi.fn(),
      closeTab: vi.fn(),
      closeOtherTabs: vi.fn(),
      closeAllTabs: vi.fn(),
      closeAllTerminalTabs: vi.fn(),
      setTerminalTabSessionId: vi.fn(),
      setAgentChatTabSession: vi.fn(),
      setAgentChatTabSubagentControl: vi.fn(),
      setTerminalTabAgentKind: vi.fn(),
      setBrowserTabFaviconUrl: vi.fn(),
      setBrowserTabUrl: vi.fn(),
      toggleTabPinned: vi.fn(),
      reorderTab: vi.fn(),
      renameTab: vi.fn(),
      setFileTabDirty: vi.fn(),
      refreshFileTabFromDisk: vi.fn(),
    } as ShortContext["tabStoreState"],
    activeWorkspaceId: "workspace-1",
    splitPaneStoreState: {
      layoutByWorkspaceId: {},
      getLayout: vi.fn(),
      getActivePane: vi.fn(() => null),
      getPane: vi.fn(() => null),
      getPaneForTab: vi.fn(() => null),
      getAllPanes: vi.fn(() => []),
      setActivePane: vi.fn(),
      selectTab: vi.fn(),
      registerTabInPane: vi.fn(),
      unregisterTabFromPane: vi.fn(),
      createAdjacentPaneWithTab: vi.fn(),
      splitPane: vi.fn(),
      moveTab: vi.fn(),
      reorderTab: vi.fn(),
      updateSplitRatio: vi.fn(),
    } as ShortContext["splitPaneStoreState"],
    terminalTabTitle: "terminal.title",
    commands: {
      setSelectedRepoId: vi.fn(),
      setSelectedWorkspaceId: vi.fn(),
      load: vi.fn(async () => {}),
      createProject: vi.fn(async () => {}),
      deleteProject: vi.fn(async () => {}),
      updateProjectConfig: vi.fn(async () => {}),
      createWorkspace: vi.fn(async () => {}),
      closeWorkspace: vi.fn(async () => {}),
      refreshWorkspaceGitChanges: vi.fn(async () => {}),
      selectTab: vi.fn(),
      createTab: vi.fn(async () => {}),
      openTab: vi.fn(),
      addTab: vi.fn(),
      setTabProjection: vi.fn(),
      closeTab: vi.fn(),
      closeOtherTabs: vi.fn(),
      closeAllTabs: vi.fn(),
      toggleTabPinned: vi.fn(),
      reorderTab: vi.fn(),
      renameTab: vi.fn(),
      setFileTabDirty: vi.fn(),
      refreshFileTabFromDisk: vi.fn(),

      setDisplayRepoIds: vi.fn(),
      setLeftPaneWidth: vi.fn(),
      setRightPaneWidth: vi.fn(),
      toggleLeftPaneVisibility: vi.fn(),
      toggleRightPaneVisibility: vi.fn(),
      activateWorkspacePane: vi.fn(),
      openCreateWorkspaceDialog: vi.fn(),
      focusWorkspaceFileTree: vi.fn(),
      openWorkspaceFileSearch: vi.fn(),
      renameWorkspace: vi.fn(),
      reorderWorkspace: vi.fn(),
      renameWorkspaceBranch: vi.fn(),
      openEntryInExternalApp: vi.fn(async () => {}),
    } as unknown as ShortContext["commands"],
    navigate: vi.fn(),
    ...input,
  };
}

describe("processShortcuts", () => {
  it("does not consume escape when the matched shortcut is not eligible to run", () => {
    const context = createShortcutContext({
      pathname: "/",
    });
    const target = document.createElement("textarea");
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const event = new KeyboardEvent("keydown", { key: "Escape" });

    Object.defineProperty(event, "target", { value: target });
    Object.defineProperty(event, "preventDefault", { value: preventDefault });
    Object.defineProperty(event, "stopPropagation", { value: stopPropagation });

    processShortcuts(getShortcutDefinitions(), context, event, "mac");

    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
  });

  it("consumes escape when the close-keybindings shortcut is eligible", () => {
    const navigate = vi.fn();
    const context = createShortcutContext({
      pathname: "/settings",
      isWorkspaceRoute: false,
      navigate,
    });
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const event = new KeyboardEvent("keydown", { key: "Escape" });

    Object.defineProperty(event, "preventDefault", { value: preventDefault });
    Object.defineProperty(event, "stopPropagation", { value: stopPropagation });

    processShortcuts(getShortcutDefinitions(), context, event, "mac");

    expect(navigate).toHaveBeenCalledWith("/");
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
  });

  it("matches Mod to Command on macOS and to Control elsewhere", () => {
    const toggleLeftPaneVisibility = vi.fn();
    const context = createShortcutContext();
    context.commands.toggleLeftPaneVisibility = toggleLeftPaneVisibility;
    const press = (init: KeyboardEventInit, platform: "mac" | "windows") =>
      processShortcuts(
        getShortcutDefinitions(),
        context,
        new KeyboardEvent("keydown", { key: "b", ...init }),
        platform,
      );

    press({ ctrlKey: true }, "mac");
    expect(toggleLeftPaneVisibility).not.toHaveBeenCalled();
    press({ metaKey: true }, "mac");
    press({ ctrlKey: true }, "windows");
    expect(toggleLeftPaneVisibility).toHaveBeenCalledTimes(2);
  });
});
