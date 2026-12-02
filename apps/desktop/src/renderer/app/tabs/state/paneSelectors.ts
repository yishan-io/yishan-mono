import { findLeaf, findLeafByTabId } from "./split-pane/treeNavigation";
import type { PaneLeaf, SplitPaneStateSlice } from "./split-pane/types";
import type { Tab } from "./tab-list";

/**
 * Tab and pane selectors — pure functions from State to values
 * (desktop-renderer-refactor-rules.md). They take State as an argument and
 * never call `getState()`. React code subscribes with `tabStore((state) =>
 * selectActivePane(state, workspaceId))`; non-React code passes a snapshot.
 *
 * Only pane queries that hide split-pane tree structure are named. Trivial
 * reads (selected tab id, tab list) stay inline at the call site.
 */

/** Reads the split-pane layout of one workspace. */
export function selectLayoutByWorkspaceId(
  state: { layoutByWorkspaceId: Record<string, SplitPaneStateSlice> },
  workspaceId: string,
): SplitPaneStateSlice | undefined {
  return state.layoutByWorkspaceId[workspaceId];
}

/** Reads the active pane of one workspace layout. */
export function selectActivePane(
  state: { layoutByWorkspaceId: Record<string, SplitPaneStateSlice> },
  workspaceId: string,
): PaneLeaf | null {
  const layout = state.layoutByWorkspaceId[workspaceId];
  return layout ? findLeaf(layout.root, layout.activePaneId) : null;
}

/** Reads one pane of a workspace layout. */
export function selectPane(
  state: { layoutByWorkspaceId: Record<string, SplitPaneStateSlice> },
  workspaceId: string,
  paneId: string,
): PaneLeaf | null {
  const layout = state.layoutByWorkspaceId[workspaceId];
  return layout ? findLeaf(layout.root, paneId) : null;
}

/** Reads the pane that currently hosts one tab. */
export function selectPaneForTab(
  state: { layoutByWorkspaceId: Record<string, SplitPaneStateSlice> },
  workspaceId: string,
  tabId: string,
): PaneLeaf | null {
  const layout = state.layoutByWorkspaceId[workspaceId];
  return layout ? findLeafByTabId(layout.root, tabId) : null;
}

/** Reads the tabs of one pane in the order the tab bar shows them: pinned tabs first. */
export function selectPaneTabs(state: { tabs: Tab[] }, pane: Pick<PaneLeaf, "tabIds">): Tab[] {
  const tabById = new Map(state.tabs.map((tab) => [tab.id, tab]));
  const tabs = pane.tabIds.flatMap((tabId) => tabById.get(tabId) ?? []);
  return [...tabs.filter((tab) => tab.pinned), ...tabs.filter((tab) => !tab.pinned)];
}
