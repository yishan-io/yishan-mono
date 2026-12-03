/**
 * Workspace Domain public API: projects and the workspaces they group.
 *
 * Exports the stable command surface, models, and the public State surfaces
 * (selectors + actions). External code reads `projectStore` with
 * `projectStore.getState()` or `projectStore(selector)`; other Stores are internal.
 */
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
  closeWorkspace,
  createWorkspace,
  deleteLocalFolder,
  openCreateWorkspaceDialog,
  reorderWorkspace,
  subscribeOpenCreateWorkspaceDialog,
} from "./commands/workspaceCommands";

export { applyLocalFolderImport } from "./commands/localFolderCommands";
export {
  buildWorkspaceOpenProjectEntries,
  openWorkspaceEntries,
} from "./commands/workspaceWarmupCommand";

export {
  workspaceStatusStore,
  type WorkspaceAgentStatus,
  type WorkspaceChangeTotals,
  type WorkspaceUnreadTone,
} from "./state/workspaceStatusStore";

export { workspaceTone } from "./workspaceTone";
export { startClearSelectedUnread } from "./subscriptions/clearSelectedUnread";
export { startWorkspaceStatusCleanup, subscribeClosedWorkspaces } from "./subscriptions/closedWorkspaces";
export { startWorkspaceListSync } from "./subscriptions/workspaceListSync";
export { invalidateWorkspaceViews, subscribeWorkspaceViewInvalidation } from "./viewInvalidation";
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
export { DeleteWorkspaceDialog } from "./features/delete-workspace/DeleteWorkspaceDialog";
export { WorkspaceInfoPopperView } from "./features/workspace-status/WorkspaceInfoPopperView";

export { WorkspaceErrorStateView } from "./features/workspace-status/WorkspaceErrorStateView";
export { ScriptOutputDialog } from "./features/workspace-status/ScriptOutputDialog";
export { createWorkspaceEventHandlers, startWorkspaceEventHandlers } from "./subscriptions/workspaceEventHandlers";
// Workspace preferences + branch-naming settings (desktop7 Phase 23 — moved from Settings).
export { WorkspaceSettingsView } from "./features/workspace-preferences/WorkspaceSettingsView";
// Workspace display + local-folder model helpers (desktop7 Phase 24 — moved from root helpers).
export {
  resolveHydratedWorkspaceDisplayMetadata,
  resolveWorkspaceListDisplayName,
  workspaceName,
  workspaceTitle,
} from "./naming";

export { isFolderWorkspace } from "./local-folder";

export { listWorkspacePullRequests } from "./daemon/workspacePullRequests";

export { workspaceQueries } from "./queries/workspaceQueries";

// Projects: a project groups its workspaces (the daemon returns ProjectWithWorkspaces).
export {
  filterVisibleProjects,
  projectDefaultBranch,
  projectPath,
  projectPrimaryWorkspace,
  supportsGitFeatures,
} from "./projectRules";

export type { WorkspaceStoreOrganizationPreference } from "./projectTypes";
export { deleteProject, updateProjectConfig } from "./commands/projectCommands";
export {
  getProjectListPreferences,
  setProjectListPreferences,
} from "./daemon/projectListPreferences";

export type { ProjectListPreference } from "./daemon/projectListPreferences";
export { projectStore } from "./state/projectStore";
export {
  getProject,
  getProjectOfWorkspace,
  isProjectsLoaded,
  getProjects,
  getLastUsedExternalAppId,
  getVisibleProjectIds,
  useIsProjectsLoaded,
  useLastUsedExternalAppId,
  useProject,
  useProjects,
  useVisibleProjectIds,
} from "./state/projectLookups";

// Stable UI entry points for cross-feature composition.
// The combined Project/Node/Workspace navigator moved to
// `app/features/navigator`; Project keeps its
// list rules, read surface, and the project-config/delete dialogs.
export { CreateProjectDialogView } from "./features/create-project/CreateProjectDialogView";
export { CreateProjectFormView } from "./features/create-project/CreateProjectFormView";

export { ProjectConfigDialogView } from "./features/project-config/ProjectConfigDialogView";
export { DeleteProjectDialog } from "./features/project-delete/DeleteProjectDialog";

export { useExternalAppMenu } from "./hooks/useExternalAppMenu";
export { useSelectedWorkspace } from "./hooks/useSelectedWorkspace";
export { useGitLocalProjectPromotion } from "./hooks/useGitLocalProjectPromotion";

export { setVisibleProjectIds } from "./commands/projectVisibilityCommands";
export { moveProject } from "./commands/projectOrderCommands";

export { projectQueries } from "./queries/projectQueries";
export { refreshProjects, updateCachedProjects } from "./commands/projectCache";
