import type { SelectedTab, TabsApi } from "@renderer/app/contracts/tabs";
import { tabFocusApi } from "../runtime/tabFocusIntent";
import { findOppositePaneId } from "../state/split-pane";
import { splitPaneStore } from "../state/splitPaneStore";
import { tabStore } from "../state/tabStore";

const SPLIT_DIRECTION = "horizontal";
const SPLIT_PLACEMENT = "second";

let lastSelectedTab: SelectedTab;

/** The selected tab, as the same object while it stays the same tab (useSyncExternalStore needs that). */
function readSelectedTab(): SelectedTab {
  const { tabs, selectedTabId } = tabStore.getState();
  const tab = tabs.find((item) => item.id === selectedTabId);
  const next = tab ? { kind: tab.kind, key: tab.id, workspaceId: tab.workspaceId } : undefined;
  if (
    next?.key !== lastSelectedTab?.key ||
    next?.kind !== lastSelectedTab?.kind ||
    next?.workspaceId !== lastSelectedTab?.workspaceId
  ) {
    lastSelectedTab = next;
  }
  return lastSelectedTab;
}

/** The tab placement App offers to Domain views (`useTabs()`), over the split-pane layout. */
export const tabsApi: TabsApi = {
  openInOppositePane: (key, besideKey) => {
    const tabs = tabStore.getState().tabs;
    const tab = tabs.find((item) => item.id === key);
    if (!tab) return;
    const workspaceId = tab.workspaceId;
    const panes = splitPaneStore.getState();
    const beside = tabs.find((item) => item.id === (besideKey ?? panes.getActivePane(workspaceId)?.selectedTabId));
    if (!beside || beside.workspaceId !== workspaceId) return;
    const besidePane = panes.getPaneForTab(workspaceId, beside.id);
    const currentPane = panes.getPaneForTab(workspaceId, key);
    if (!besidePane) {
      if (currentPane) panes.selectTab(workspaceId, currentPane.id, key);
    } else if (currentPane && currentPane.id !== besidePane.id) {
      // Already shown in another pane: show it there.
      panes.selectTab(workspaceId, currentPane.id, key);
    } else if (currentPane) {
      // Shown beside nothing yet (same pane as its parent): split the pane to put it next to the parent.
      panes.splitPane(workspaceId, {
        tabId: key,
        targetPaneId: besidePane.id,
        direction: SPLIT_DIRECTION,
        placement: SPLIT_PLACEMENT,
      });
    } else {
      // Not placed in a pane yet: use the pane opposite the parent's, creating one only when absent.
      panes.setActivePane(workspaceId, besidePane.id);
      const layout = panes.getLayout(workspaceId);
      const oppositePaneId = findOppositePaneId(layout.root, besidePane.id);
      if (oppositePaneId) panes.registerTabInPane(workspaceId, key, oppositePaneId);
      else {
        panes.createAdjacentPaneWithTab(workspaceId, {
          tabId: key,
          targetPaneId: besidePane.id,
          direction: SPLIT_DIRECTION,
          placement: SPLIT_PLACEMENT,
        });
      }
    }
    tabStore.getState().selectTab(key);
  },
  focus: tabFocusApi,
  getSelectedTab: readSelectedTab,
  subscribeSelectedTab: (listener) => tabStore.subscribe(listener),
  select: (key) => {
    tabStore.getState().selectTab(key);
  },
};
