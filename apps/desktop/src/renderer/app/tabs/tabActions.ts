import { findTabKind } from "../registry/tabKinds";
import { tabStore } from "../state/tabStore";
import type { Tab } from "../state/tabs";
import { removeTab } from "./removeTab";

/**
 * What the user does with tabs. A tab follows a Domain session, so closing it
 * asks the Domain to end the session (`onClose`); the tab goes with it. Only a
 * tab whose kind is unknown is removed directly.
 */

function findTab(tabId: string): Tab | undefined {
  return tabStore.getState().tabs.find((tab) => tab.id === tabId);
}

/** Ends the sessions of the unpinned tabs in one workspace, except one tab's. */
function endUnpinnedSessions(workspaceId: string, exceptTabId?: string): void {
  const tabs = tabStore
    .getState()
    .tabs.filter((tab) => tab.workspaceId === workspaceId && tab.id !== exceptTabId && !tab.pinned);
  for (const tab of tabs) findTabKind(tab.kind)?.onClose(tab.id);
}

/** Closes one tab. */
export function closeTab(tabId: string): void {
  const tab = findTab(tabId);
  if (!tab) return;
  const kind = findTabKind(tab.kind);
  if (kind) kind.onClose(tab.id);
  else removeTab(tabId);
}

/** Closes the other unpinned tabs of one tab's workspace. */
export function closeOtherTabs(tabId: string): void {
  const tab = findTab(tabId);
  if (!tab) return;
  endUnpinnedSessions(tab.workspaceId, tabId);
  tabStore.getState().closeOtherTabs(tabId);
}

/** Closes all unpinned tabs of one tab's workspace. */
export function closeAllTabs(tabId: string): void {
  const tab = findTab(tabId);
  if (!tab) return;
  endUnpinnedSessions(tab.workspaceId);
  tabStore.getState().closeAllTabs(tabId);
}

/** Makes a preview tab permanent (double click, pin, "keep open"): the Domain behind it ends its preview. */
export function promoteTab(tabId: string): void {
  const tab = findTab(tabId);
  if (tab) findTabKind(tab.kind)?.onPromote?.(tab.id);
}
