import { closeAllTabsState, closeOtherTabsState, closeTabState } from "./close";
import { renameTabState, reorderTabState, toggleTabPinnedState } from "./layout";
import { openTabState } from "./open";

export {
  closeAllTabsState,
  closeOtherTabsState,
  closeTabState,
  openTabState,
  renameTabState,
  reorderTabState,
  toggleTabPinnedState,
};

export type {
  OpenTabInput,
  TabStoreStateSlice,
  WorkbenchTab,
  WorkbenchTabBase,
  WorkbenchTabDataByKind,
} from "./types";
export { resolveSelectedTabIdForWorkspace } from "./selection";
