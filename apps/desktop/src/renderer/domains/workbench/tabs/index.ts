import { closeAllTabsState, closeOtherTabsState, closeTabState } from "./close";
import {
  promoteTemporaryTabState,
  renameTabState,
  renameTabsForEntryRenameState,
  reorderTabState,
  toggleTabPinnedState,
} from "./layout";
import { openTabState } from "./open";

export {
  closeAllTabsState,
  closeOtherTabsState,
  closeTabState,
  openTabState,
  promoteTemporaryTabState,
  renameTabsForEntryRenameState,
  renameTabState,
  reorderTabState,
  toggleTabPinnedState,
};

export type {
  DiffFileChangeKind,
  DiffTabSource,
  FileDiffEntry,
  OpenTabInput,
  TabStoreStateSlice,
  WorkbenchTab,
  WorkbenchTabBase,
  WorkbenchTabDataByKind,
} from "./types";
export { resolveSelectedTabIdForWorkspace } from "./selection";
