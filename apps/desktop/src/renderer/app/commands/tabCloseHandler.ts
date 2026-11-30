import { stopPiSession } from "@renderer/domains/agent";
import { fileTabContentStore } from "@renderer/domains/files";
import { diffTabContentStore } from "@renderer/domains/git";
import { closeAllTabs, closeOtherTabs, closeTab, tabStore } from "@renderer/domains/workbench";
import type { WorkbenchTab } from "@renderer/domains/workbench";
import type { CloseTabOptions } from "@renderer/domains/workbench";
import { clearTabFocus } from "@renderer/domains/workbench";
import { findTabKind } from "../workbench/tabKinds";
/**
 * App Tab-close handler (desktop6-adjust.md W5 task 10-11).
 *
 * UI composition code — not a Flow. Owns resource-specific cleanup when a
 * Workbench Tab is closed, then removes the Tab through the Workbench
 * remove-Tab command. Workbench Commands stay presentation-only.
 *
 * Command direction:
 *   Workbench Tab UI
 *     -> App Tab-close handler
 *         -> Agent, Terminal, Files, or Git cleanup Command
 *         -> Workbench remove-Tab Command
 */

type AgentChatTab = Extract<WorkbenchTab, { kind: "agent-chat" }>;

/** Releases agent-chat sessions for tabs that are being closed. */
function stopAgentChatSessionsForTabs(tabs: AgentChatTab[]): void {
  for (const tab of tabs) {
    clearTabFocus(tab.id);
    // fire-and-forget: tab closure must not wait for daemon session cleanup.
    void stopPiSession(tab.id).catch(() => {});
  }
}

/** Ends the sessions of tabs that follow one; their tabs close with them. */
function closeSessionTabs(tabs: WorkbenchTab[]): void {
  for (const tab of tabs) findTabKind(tab.kind)?.onClose(tab.id);
}

/** Releases module-owned tab payloads (file/diff content) with the tab. */
function removeTabContentStores(tabIds: string[]): void {
  if (tabIds.length === 0) {
    return;
  }
  fileTabContentStore.getState().removeTabData(tabIds);
  diffTabContentStore.getState().removeTabData(tabIds);
}

/** Releases product resources for one tab, then removes it via Workbench. */
export function closeTabWithCleanup(tabId: string, options?: CloseTabOptions): void {
  const tab = tabStore.getState().tabs.find((tab) => tab.id === tabId);
  if (!tab) {
    return;
  }

  if (tab.kind === "agent-chat") {
    clearTabFocus(tab.id);
    void stopPiSession(tab.id).catch(() => {});
  }
  const sessionKind = findTabKind(tab.kind);
  if (sessionKind) {
    // The tab follows a Domain session: ending it closes the tab.
    sessionKind.onClose(tab.id);
    return;
  }
  removeTabContentStores([tabId]);
  closeTab(tabId, options);
}

/** Releases product resources for unpinned sibling tabs, then removes them via Workbench. */
export function closeOtherTabsWithCleanup(tabId: string): void {
  const tabs = tabStore.getState().tabs;
  const target = tabs.find((tab) => tab.id === tabId);
  if (!target) {
    return;
  }

  const removedTabs = tabs.filter((tab) => tab.workspaceId === target.workspaceId && tab.id !== tabId && !tab.pinned);
  const removedAgentChatTabs = removedTabs.filter((tab): tab is AgentChatTab => tab.kind === "agent-chat");
  const removedTabIds = removedTabs.map((tab) => tab.id);

  closeSessionTabs(removedTabs);
  stopAgentChatSessionsForTabs(removedAgentChatTabs);
  if (removedTabIds.length > 0) {
    removeTabContentStores(removedTabIds);
  }
  closeOtherTabs(tabId);
}

/** Releases product resources for all unpinned workspace tabs, then removes them via Workbench. */
export function closeAllTabsWithCleanup(tabId: string): void {
  const tabs = tabStore.getState().tabs;
  const target = tabs.find((tab) => tab.id === tabId);
  if (!target) {
    return;
  }

  const removedTabs = tabs.filter((tab) => tab.workspaceId === target.workspaceId && !tab.pinned);
  const removedAgentChatTabs = removedTabs.filter((tab): tab is AgentChatTab => tab.kind === "agent-chat");
  const removedTabIds = removedTabs.map((tab) => tab.id);

  closeSessionTabs(removedTabs);
  stopAgentChatSessionsForTabs(removedAgentChatTabs);
  if (removedTabIds.length > 0) {
    removeTabContentStores(removedTabIds);
  }
  closeAllTabs(tabId);
}
