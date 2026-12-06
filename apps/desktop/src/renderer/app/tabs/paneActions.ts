import { endTabDrag } from "./state/dragStore";
import { selectPane } from "./state/paneSelectors";
import type { SplitDirection } from "./state/split-pane";
import { splitPaneStore } from "./state/splitPaneStore";
import { tabStore } from "./state/tabStore";
import { closeTab, promoteTab } from "./tabActions";
import { requestTabFocus } from "./tabFocus";
import { findTabKind } from "./tabKinds";

/** What the user does with the tabs and panes of one workspace. */

export type SplitDropRegion = "left" | "right" | "top" | "bottom" | "center";

type Split = { direction: SplitDirection; placement: "first" | "second" };

const SPLIT_BY_REGION: Record<Exclude<SplitDropRegion, "center">, Split> = {
  left: { direction: "horizontal", placement: "first" },
  right: { direction: "horizontal", placement: "second" },
  top: { direction: "vertical", placement: "first" },
  bottom: { direction: "vertical", placement: "second" },
};

/** Selects a tab the user picked (tab bar or shortcut); its content takes focus when the kind has something to focus. */
export function selectPaneTab(workspaceId: string, paneId: string, tabId: string): void {
  splitPaneStore.getState().selectTab(workspaceId, paneId, tabId);
  tabStore.getState().selectTab(tabId);
  const kind = tabStore.getState().tabs.find((tab) => tab.id === tabId)?.kind;
  const target = kind ? findTabKind(kind)?.focusTarget : undefined;
  if (target) requestTabFocus(tabId, target, "auto");
}

export function closePaneTab(workspaceId: string, tabId: string): void {
  splitPaneStore.getState().unplaceTab(workspaceId, tabId);
  closeTab(tabId);
}

/** Pins or unpins a tab; pinning a preview makes it permanent. */
export function toggleTabPinned(tabId: string): void {
  const { tabs, toggleTabPinned: toggle } = tabStore.getState();
  if (tabs.find((tab) => tab.id === tabId)?.isPreview) promoteTab(tabId);
  toggle(tabId);
}

export function focusPane(workspaceId: string, paneId: string): void {
  splitPaneStore.getState().setActivePane(workspaceId, paneId);
  const pane = selectPane(splitPaneStore.getState(), workspaceId, paneId);
  if (pane?.selectedTabId) tabStore.getState().selectTab(pane.selectedTabId);
}

/** Moves the selected tab of a pane into a new pane beside it; the last tab of a pane stays. */
export function splitSelectedTab(workspaceId: string, paneId: string, direction: SplitDirection): void {
  const pane = selectPane(splitPaneStore.getState(), workspaceId, paneId);
  if (!pane?.selectedTabId || pane.tabIds.length <= 1) return;
  splitPaneStore.getState().splitPane(workspaceId, {
    tabId: pane.selectedTabId,
    targetPaneId: paneId,
    direction,
    placement: "second",
  });
  tabStore.getState().selectTab(pane.selectedTabId);
}

/** Drops a tab on a pane: the center moves it there, an edge splits the pane. */
export function dropTabOnPane(workspaceId: string, paneId: string, tabId: string, region: SplitDropRegion): void {
  if (region === "center") {
    splitPaneStore.getState().moveTab(workspaceId, tabId, paneId);
  } else {
    splitPaneStore.getState().splitPane(workspaceId, { tabId, targetPaneId: paneId, ...SPLIT_BY_REGION[region] });
  }
  tabStore.getState().selectTab(tabId);
  // The dragged tab may be unmounted by the move, and then never reports the end of the drag.
  endTabDrag();
}
