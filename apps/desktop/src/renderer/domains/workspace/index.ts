/**
 * Workspace Domain public API: projects and the workspaces they group.
 *
 * Exports the stable command surface, models, and the public State surfaces
 * (selectors + actions). External code reads `projectStore` with
 * `projectStore.getState()` or `projectStore(selector)`; other Stores are internal.
 */
export { getNavigatorWorkspaceIds } from "./state/workspaceOrder";
export {
  getWorkspace,
  getWorkspaces,
  isWorkspaceListLoaded,
  useWorkspace,
  useWorkspaces,
} from "./state/workspaceLookups";

export { closeWorkspace, createWorkspace, openCreateWorkspaceDialog } from "./commands/workspaceCommands";

export {
  workspaceStatusStore,
  type WorkspaceAgentStatus,
  type WorkspaceUnreadTone,
} from "./state/workspaceStatusStore";

export { startClearSelectedUnread } from "./subscriptions/clearSelectedUnread";
export { startWorkspaceStatusCleanup, subscribeClosedWorkspaces } from "./subscriptions/closedWorkspaces";
export { startWorkspaceListSync } from "./subscriptions/workspaceListSync";
export { invalidateWorkspaceViews, subscribeWorkspaceViewInvalidation } from "./viewInvalidation";
export { type WorkspaceSelectionState, workspaceSelectionStore } from "./state/workspaceSelectionStore";
export { startWorkspaceListReloadOnIdentityChange } from "./subscriptions/workspaceScopeReload";
export { refreshWorkspaceLists } from "./queries/workspaceListRefresh";
export { resolveLocalWorkspaceIdForProject, resolveWorkspaceProjectId } from "./workspaceTypes";

export {
  workspaceCreateProgressStore,
  type WorkspaceCreateProgressEntry,
  type WorkspaceCreateProgressStep,
} from "./state/workspaceCreateProgressStore";

// Stable UI entry points for cross-feature composition.

export { WorkspaceErrorStateView } from "./features/workspace-status/WorkspaceErrorStateView";
export { ScriptOutputDialog } from "./features/workspace-status/ScriptOutputDialog";
export { startWorkspaceEventHandlers } from "./subscriptions/workspaceEventHandlers";
// Workspace preferences + branch-naming settings (desktop7 Phase 23 — moved from Settings).
export { WorkspaceSettingsView } from "./features/workspace-preferences/WorkspaceSettingsView";
// Workspace display + local-folder model helpers (desktop7 Phase 24 — moved from root helpers).
export { workspaceName, workspaceTitle } from "./naming";

export { isFolderWorkspace } from "./local-folder";

export { listWorkspacePullRequests } from "./daemon/workspacePullRequests";

// Projects: a project groups its workspaces (the daemon returns ProjectWithWorkspaces).
export { projectDefaultBranch, projectPath, supportsGitFeatures } from "./projectRules";

export { deleteProject } from "./commands/projectCommands";

export { projectStore } from "./state/projectStore";
export {
  getProject,
  getProjectOfWorkspace,
  isProjectsLoaded,
  getProjects,
  getLastUsedExternalAppId,
  useIsProjectsLoaded,
  useLastUsedExternalAppId,
  useProject,
  useProjects,
  useVisibleProjectIds,
} from "./state/projectLookups";

// Stable UI entry points for cross-feature composition.
export { NavigatorView } from "./features/navigator/NavigatorView";
export { ProjectFilter } from "./features/navigator/ProjectFilter";
export { ProjectSelector } from "./features/select-workspace/ProjectSelector";
export { WorkspaceSelector } from "./features/select-workspace/WorkspaceSelector";
export { CommandsMenu } from "./features/project-commands/CommandsMenu";
export { CreateProjectDialogView } from "./features/create-project/CreateProjectDialogView";
export { CreateProjectFormView } from "./features/create-project/CreateProjectFormView";

export { ProjectConfigDialogView } from "./features/project-config/ProjectConfigDialogView";
export { DeleteProjectDialog } from "./features/project-delete/DeleteProjectDialog";

export { useExternalAppMenu } from "./hooks/useExternalAppMenu";
export { useSelectedWorkspace } from "./hooks/useSelectedWorkspace";
export { useReportActiveWorkspace } from "./hooks/useReportActiveWorkspace";
export { useGitLocalProjectPromotion } from "./hooks/useGitLocalProjectPromotion";

export { refreshProjects, updateCachedProjects } from "./commands/projectCache";
