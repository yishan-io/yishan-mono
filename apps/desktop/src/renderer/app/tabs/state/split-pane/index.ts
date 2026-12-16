export { openBeside } from "./openBeside";
export {
  activatePane,
  addTabToPane,
  moveTabToPane,
  removeTabFromPane,
  reorderTabInPane,
  selectTabInPane,
  setSplitRatio,
  splitPaneWithTab,
} from "./operations";

export { splitRootPane } from "./splitRootPane";
export {
  collectLeaves,
  createLeaf,
  findLeaf,
  findLeafByTabId,
  findOppositePaneId,
} from "./treeNavigation";

export type { PaneBranch, PaneLayout, PaneLeaf, SplitDirection, SplitPaneNode } from "./types";
