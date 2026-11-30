/**
 * Workspace feature public API.
 *
 * Exports the stable command surface, workspace models, and the public State
 * surfaces (selectors + actions). The Workspace Stores are internal.
 */
export type { WorkspaceGitChangeTotals, WorkspaceItem, WorkspaceStatus } from "./workspaceTypes";
export type { WorkspaceRecord } from "./api/types";

export { orderNavigatorWorkspaces, type NavigatorWorkspaceEntry } from "./navigatorOrder";
export { getNavigatorWorkspaceIds } from "./state/workspaceOrder";
export {
  getWorkspace,
  getWorkspaceByWorktreePath,
  getWorkspaces,
  isWorkspaceListLoaded,
  useWorkspace,
  useWorkspaces,
} from "./state/workspaceLookups";
export {
  activateWorkspacePane,
  closeWorkspace,
  createWorkspace,
  deleteLocalFolder,
  focusWorkspaceFileTree,
  openCreateWorkspaceDialog,
  reorderWorkspace,
  selectFolderInFileTree,
  subscribeOpenCreateWorkspaceDialog,
  toggleLeftPaneVisibility,
  toggleRightPaneVisibility,
} from "./commands/workspaceCommands";
export { applyLocalFolderImport } from "./commands/localFolderCommands";
export {
  buildWorkspaceOpenProjectEntries,
  openWorkspaceEntries,
} from "./commands/workspaceWarmupCommand";
export { startWorkspaceListSync } from "./subscriptions/workspaceListSync";
export { type WorkspaceSelectionState, workspaceSelectionStore } from "./state/workspaceSelectionStore";
export { startWorkspaceListReloadOnIdentityChange } from "./subscriptions/workspaceScopeReload";
export { refreshWorkspaceLists } from "./queries/workspaceListRefresh";
export {
  resolveLocalWorkspaceIdForProject,
  resolveWorkspaceIdForProject,
  resolveWorkspaceProjectId,
} from "./workspaceTypes";
export {
  workspaceCreateProgressStore,
  type WorkspaceCreateProgressEntry,
  type WorkspaceCreateProgressStep,
} from "./state/workspaceCreateProgressStore";

// Stable UI entry points for cross-feature composition.
export { workspaceSettingsStore } from "./state/workspaceSettingsStore";

export { CreateWorkspaceDialogView } from "./features/create-workspace/CreateWorkspaceDialogView";
export { RenameWorkspaceDialogView } from "./features/rename-workspace/RenameWorkspaceDialogView";
export { WorkspaceDeleteDialogView } from "./features/delete-workspace/WorkspaceDeleteDialogView";
export { WorkspaceInfoPopperView } from "./features/workspace-status/WorkspaceInfoPopperView";
export {
  type PendingWorkspaceDeletion,
  useWorkspaceDeletionFlow,
} from "./features/delete-workspace/useWorkspaceDeletionFlow";
export { useWorkspaceInfoHover } from "./features/workspace-status/useWorkspaceInfoHover";
export { enqueueWorkspaceErrorNotice } from "./state/workspaceLifecycleNoticeStore";
export { WorkspaceErrorStateView } from "./features/workspace-status/WorkspaceErrorStateView";
export { WorkspaceLifecycleNoticeView } from "./features/workspace-status/WorkspaceLifecycleNoticeView";
export { createWorkspaceEventHandlers, startWorkspaceEventHandlers } from "./subscriptions/workspaceEventHandlers";
// Workspace preferences + branch-naming settings (desktop7 Phase 23 — moved from Settings).
export { WorkspaceSettingsView } from "./features/workspace-preferences/WorkspaceSettingsView";
// Workspace display + local-folder model helpers (desktop7 Phase 24 — moved from root helpers).
export { resolveHydratedWorkspaceDisplayMetadata, resolveWorkspaceListDisplayName } from "./naming";
export { isFolderWorkspace } from "./local-folder";

export { getWorkspaceRpc } from "./daemon/daemonWorkspaceClient";
export { workspaceQueries } from "./queries/workspaceQueries";
