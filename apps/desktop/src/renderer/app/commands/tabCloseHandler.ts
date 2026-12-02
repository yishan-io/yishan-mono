import { findTabKind } from "../registry/tabKinds";
import { tabStore } from "../state/tabStore";
import type { Tab } from "../state/tabs";
import { closeAllTabs, closeOtherTabs, closeTab } from "./tabCommands";

/**
 * Closing tabs. A tab follows a Domain session, so closing it asks the Domain
 * to end the session (`onClose`); the tab closes with it. Only a tab whose kind
 * is unknown is removed directly.
 */

/** Ends the sessions of tabs that follow one; their tabs close with them. */
function closeSessionTabs(tabs: Tab[]): void {
  for (const tab of tabs) findTabKind(tab.kind)?.onClose(tab.id);
}

/** Ends the session of one tab (the tab closes with it). */
export function closeTabWithCleanup(tabId: string): void {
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

  closeTab(tabId);
}

/** Releases product resources for unpinned sibling tabs, then removes them. */
export function closeOtherTabsWithCleanup(tabId: string): void {
  const tabs = tabStore.getState().tabs;
  const target = tabs.find((tab) => tab.id === tabId);
  if (!target) {
    return;
  }

  const removedTabs = tabs.filter((tab) => tab.workspaceId === target.workspaceId && tab.id !== tabId && !tab.pinned);

  closeSessionTabs(removedTabs);
  closeOtherTabs(tabId);
}

/** Releases product resources for all unpinned workspace tabs, then removes them. */
export function closeAllTabsWithCleanup(tabId: string): void {
  const tabs = tabStore.getState().tabs;
  const target = tabs.find((tab) => tab.id === tabId);
  if (!target) {
    return;
  }

  const removedTabs = tabs.filter((tab) => tab.workspaceId === target.workspaceId && !tab.pinned);

  closeSessionTabs(removedTabs);
  closeAllTabs(tabId);
}

/** The user made a preview tab permanent (double click, pin, "keep open"): the Domain behind it ends its preview. */
export function promoteTabWithCleanup(tabId: string): void {
  const tab = tabStore.getState().tabs.find((item) => item.id === tabId);
  if (!tab) return;
  findTabKind(tab.kind)?.onPromote?.(tab.id);
}
