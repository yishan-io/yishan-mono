import { diffTabContentStore } from "@renderer/domains/git";
import { closeAllTabs, closeOtherTabs, closeTab, promoteTemporaryTab, tabStore } from "@renderer/domains/workbench";
import type { WorkbenchTab } from "@renderer/domains/workbench";
import type { CloseTabOptions } from "@renderer/domains/workbench";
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

/** Ends the sessions of tabs that follow one; their tabs close with them. */
function closeSessionTabs(tabs: WorkbenchTab[]): void {
  for (const tab of tabs) findTabKind(tab.kind)?.onClose(tab.id);
}

/** Releases module-owned tab payloads (diff content) with the tab. */
function removeTabContentStores(tabIds: string[]): void {
  if (tabIds.length === 0) {
    return;
  }
  diffTabContentStore.getState().removeTabData(tabIds);
}

/** Releases product resources for one tab, then removes it via Workbench. */
export function closeTabWithCleanup(tabId: string, options?: CloseTabOptions): void {
  const tab = tabStore.getState().tabs.find((tab) => tab.id === tabId);
  if (!tab) {
    return;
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
  const removedTabIds = removedTabs.map((tab) => tab.id);

  closeSessionTabs(removedTabs);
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
  const removedTabIds = removedTabs.map((tab) => tab.id);

  closeSessionTabs(removedTabs);
  if (removedTabIds.length > 0) {
    removeTabContentStores(removedTabIds);
  }
  closeAllTabs(tabId);
}

/**
 * The user made a preview tab permanent (double click, pin, "keep open"): the
 * Domain behind a session-following tab ends its preview; a diff tab still
 * holds its own flag.
 */
export function promoteTabWithCleanup(tabId: string): void {
  const tab = tabStore.getState().tabs.find((item) => item.id === tabId);
  if (!tab) return;
  const def = findTabKind(tab.kind);
  if (def) def.onPromote?.(tab.id);
  else promoteTemporaryTab(tabId);
}
