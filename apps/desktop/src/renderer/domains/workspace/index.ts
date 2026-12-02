/**
 * Workspace Domain public API: projects and the workspaces they group.
 *
 * Exports the stable command surface, models, and the public State surfaces
 * (selectors + actions). External code reads `projectStore` with
 * `projectStore.getState()` or `projectStore(selector)`; other Stores are internal.
 */
export type { WorkspaceGitChangeTotals } from "./workspaceTypes";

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

export {
  CreateWorkspaceDialogView,
  type CreateWorkspaceTaskRunDraft,
} from "./features/create-workspace/CreateWorkspaceDialogView";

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
export {
  resolveHydratedWorkspaceDisplayMetadata,
  resolveWorkspaceListDisplayName,
  workspaceName,
  workspaceTitle,
} from "./naming";

export { isFolderWorkspace } from "./local-folder";

export {
  listWorkspacePullRequests,
  fetchRefreshedWorkspace,
  resolveWorkspaceId,
} from "./daemon/daemonWorkspaceClient";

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
} from "./daemon/projectDaemonClient";

export type { ProjectListPreference } from "./daemon/projectDaemonClient";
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
// `app/features/project-workspace-navigator`; Project keeps its
// list rules, read surface, and the project-config/delete dialogs.
export { CreateProjectDialogView } from "./features/create-project/CreateProjectDialogView";
export { CreateProjectFormView } from "./features/create-project/CreateProjectFormView";

export { ProjectConfigDialogView } from "./features/project-config/ProjectConfigDialogView";
export { ProjectDeleteDialogView } from "./features/project-delete/ProjectDeleteDialogView";
export { useProjectDeletionFlow } from "./features/project-delete/useProjectDeletionFlow";
export { renderProjectIcon } from "./ui/projectIcons";

export { useGitLocalProjectPromotion } from "./hooks/useGitLocalProjectPromotion";

export { setVisibleProjectIds } from "./commands/projectVisibilityCommands";
export { moveProject } from "./commands/projectOrderCommands";

export { projectQueries } from "./queries/projectQueries";
export { refreshProjects, updateCachedProjects } from "./commands/projectCache";
