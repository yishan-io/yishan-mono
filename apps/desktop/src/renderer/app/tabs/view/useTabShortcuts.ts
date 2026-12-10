import { agentSessionStore, openClaudeCode } from "@renderer/domains/agent";
import { openBrowser, reloadWebview } from "@renderer/domains/browser";
import { createNewWhiteboard } from "@renderer/domains/files";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { getWorkspaces, workspaceStore } from "@renderer/domains/workspace";
import { useHotkey, useHotkeys } from "@tanstack/react-hotkeys";
import { useTranslation } from "react-i18next";
import { TAB_INDEX_HOTKEYS, appHotkeys } from "../../../shortcuts/appHotkeys";
import { getHotkeyPlatform } from "../../../shortcuts/hotkeys";
import { selectPaneTab } from "../paneActions";
import { selectPaneTabs } from "../state/paneSelectors";
import { splitPaneStore } from "../state/splitPaneStore";
import { tabStore } from "../state/tabStore";
import { closeTab } from "../tabActions";
import { requestTabFocus } from "../tabFocus";

function getActiveWorkspaceId(): string {
  return workspaceStore.getState().activeWorkspaceId;
}

function getSelectedTab() {
  const { tabs, selectedTabId } = tabStore.getState();
  return tabs.find((tab) => tab.id === selectedTabId);
}

/**
 * Outside macOS, Mod+W is Ctrl+W, which a focused terminal keeps for itself (delete the previous
 * word) rather than closing its tab.
 */
function isTerminalKeepingCloseKey(): boolean {
  const focused = document.activeElement;
  return getHotkeyPlatform() !== "mac" && focused instanceof Element && Boolean(focused.closest(".xterm"));
}

/** Selects the tab at `index` in the active pane, pinned tabs first. */
function selectTabAtIndex(index: number): void {
  const workspaceId = getActiveWorkspaceId();
  const activePane = workspaceId ? splitPaneStore.getState().getActivePane(workspaceId) : undefined;
  if (!activePane) {
    return;
  }

  const tab = selectPaneTabs(tabStore.getState(), activePane)[index];
  if (tab) selectPaneTab(workspaceId, activePane.id, tab.id);
}

/** Registers the shortcuts that open, close, select and act on the tabs of the active workspace. */
export function useTabShortcuts(): void {
  const { t } = useTranslation();
  const openTerminal = () => {
    const workspaceId = getActiveWorkspaceId();
    if (workspaceId) {
      terminalSessionStore.getState().open({ workspaceId, title: t("terminal.title") });
    }
  };

  useHotkey(appHotkeys["new-tab"], openTerminal);
  useHotkey(appHotkeys["open-terminal"], openTerminal);
  useHotkey(appHotkeys["close-tab"], () => closeTab(tabStore.getState().selectedTabId), {
    enabled: () => Boolean(tabStore.getState().selectedTabId) && !isTerminalKeepingCloseKey(),
  });

  useHotkey(appHotkeys["open-agent-chat"], () => {
    const workspaceId = getActiveWorkspaceId();
    const cwd = getWorkspaces().find((workspace) => workspace.id === workspaceId)?.localPath;
    if (workspaceId && cwd) {
      agentSessionStore.getState().open({ workspaceId, cwd });
    }
  });

  useHotkey(appHotkeys["open-claude-chat"], () => {
    const workspaceId = getActiveWorkspaceId();
    const cwd = getWorkspaces().find((workspace) => workspace.id === workspaceId)?.localPath;
    if (workspaceId && cwd) {
      // A chat or a terminal, as the user set in Settings → Agent CLIs.
      void openClaudeCode({ workspaceId, cwd, title: t("agentChat.claude.title") });
    }
  });

  useHotkey(appHotkeys["open-browser"], () => {
    const workspaceId = getActiveWorkspaceId();
    if (workspaceId) {
      openBrowser({ workspaceId, reuseExisting: false });
    }
  });

  useHotkey(appHotkeys["open-whiteboard"], () => {
    const workspaceId = getActiveWorkspaceId();
    if (workspaceId) {
      void createNewWhiteboard(workspaceId);
    }
  });

  // Mod+R and Mod+L do nothing on other tabs, so they stay free for the focused element there.
  useHotkey(appHotkeys["reload-browser-tab"], () => reloadWebview(tabStore.getState().selectedTabId), {
    enabled: () => getSelectedTab()?.kind === "browser",
  });

  useHotkey(
    appHotkeys["focus-agent-chat-composer"],
    () => requestTabFocus(tabStore.getState().selectedTabId, "agent-composer", "manual"),
    { enabled: () => getSelectedTab()?.kind === "agent-chat" },
  );
  useHotkeys(TAB_INDEX_HOTKEYS.map((hotkey, index) => ({ hotkey, callback: () => selectTabAtIndex(index) })));
}
