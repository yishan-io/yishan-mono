import type { TabsApi } from "@renderer/app/contracts/tabs";
import {
  createAdjacentPaneWithTab,
  findOppositePaneId,
  paneSelectTab,
  registerTabInPane,
  setActivePane,
  setSelectedTab,
  splitPaneStore,
  splitWorkspacePane,
  tabStore,
} from "@renderer/domains/workbench";

const SPLIT_DIRECTION = "horizontal";
const SPLIT_PLACEMENT = "second";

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
      if (currentPane) paneSelectTab(workspaceId, currentPane.id, key);
    } else if (currentPane && currentPane.id !== besidePane.id) {
      // Already shown in another pane: show it there.
      paneSelectTab(workspaceId, currentPane.id, key);
    } else if (currentPane) {
      // Shown beside nothing yet (same pane as its parent): split the pane to put it next to the parent.
      splitWorkspacePane(workspaceId, {
        tabId: key,
        targetPaneId: besidePane.id,
        direction: SPLIT_DIRECTION,
        placement: SPLIT_PLACEMENT,
      });
    } else {
      // Not placed in a pane yet: use the pane opposite the parent's, creating one only when absent.
      setActivePane(workspaceId, besidePane.id);
      const layout = panes.getLayout(workspaceId);
      const oppositePaneId = findOppositePaneId(layout.root, besidePane.id);
      if (oppositePaneId) registerTabInPane(workspaceId, key, oppositePaneId);
      else {
        createAdjacentPaneWithTab(workspaceId, {
          tabId: key,
          targetPaneId: besidePane.id,
          direction: SPLIT_DIRECTION,
          placement: SPLIT_PLACEMENT,
        });
      }
    }
    setSelectedTab(key);
  },
};
