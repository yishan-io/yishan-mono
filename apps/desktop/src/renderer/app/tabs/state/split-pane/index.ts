export {
  addTabToPane,
  moveTabToPane,
  removeTabFromPane,
  reorderTabInPane,
  selectTabInPane,
  activatePane,
  setSplitRatio,
  splitPaneWithTab,
} from "./operations";

export {
  collectLeaves,
  createLeaf,
  findLeaf,
  findLeafByTabId,
  findOppositePaneId,
} from "./treeNavigation";

export { openBeside } from "./openBeside";
export { splitRootPane } from "./splitRootPane";
export type { PaneBranch, PaneLeaf, SplitDirection, SplitPaneNode, PaneLayout } from "./types";
