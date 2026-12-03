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

export { closeWorkspace } from "./commands/closeWorkspace";
export { createWorkspace } from "./commands/createWorkspace";

export {
  workspaceStatusStore,
  type WorkspaceAgentStatus,
  type WorkspaceUnreadTone,
} from "./state/workspaceStatusStore";

export { startClearSelectedUnread } from "./subscriptions/clearSelectedUnread";
export { startWorkspaceStatusCleanup, subscribeClosedWorkspaces } from "./subscriptions/closedWorkspaces";
export { startGitLocalPromotion } from "./subscriptions/gitLocalPromotion";
export { startWorkspaceListSync } from "./subscriptions/workspaceListSync";
export { invalidateWorkspaceViews, subscribeWorkspaceViewInvalidation } from "./viewInvalidation";
export { workspaceSelectionStore } from "./state/workspaceSelectionStore";
export { startWorkspaceListReloadOnIdentityChange } from "./subscriptions/workspaceScopeReload";
export { refreshWorkspaceLists } from "./queries/workspaceListRefresh";
export { resolveLocalWorkspaceIdForProject, resolveWorkspaceProjectId } from "./project/workspaceProject";

export {
  workspaceCreateProgressStore,
  type WorkspaceCreateProgressEntry,
  type WorkspaceCreateProgressStep,
} from "./state/workspaceCreateProgressStore";

// UI entry points
export { WorkspaceErrorState } from "./features/workspace-error/WorkspaceErrorState";
export { ScriptOutputDialog } from "./features/script-output/ScriptOutputDialog";
export { startWorkspaceEventHandlers } from "./subscriptions/workspaceEventHandlers";
export { WorkspaceSettingsView } from "./features/workspace-settings/WorkspaceSettingsView";
export { workspaceName, workspaceTitle } from "./display/workspaceDisplayNames";

export { isFolderWorkspace } from "./project/localFolder";

// Projects: a project groups its workspaces (the daemon returns ProjectWithWorkspaces).
export { isGitWorkspace, projectDefaultBranch, projectPath, supportsGitFeatures } from "./project/projectRules";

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
  useVisibleProjects,
} from "./state/projectLookups";

// UI entry points
export { NavigatorView } from "./features/navigator/NavigatorView";
export { openCreateWorkspace } from "./features/navigator/popups/navigatorPopupStore";
export { ProjectFilter } from "./features/navigator/ProjectFilter";
export { ProjectSelector } from "./features/select-workspace/ProjectSelector";
export { WorkspaceSelector } from "./features/select-workspace/WorkspaceSelector";
export { CommandsMenu } from "./features/project-commands/CommandsMenu";
export { CreateProjectDialog } from "./features/create-project/CreateProjectDialog";
export { CreateProjectForm } from "./features/create-project/CreateProjectForm";

export { DeleteProjectDialog } from "./features/delete-project/DeleteProjectDialog";

export { useExternalAppMenu } from "./hooks/useExternalAppMenu";
export { useSelectedWorkspace } from "./hooks/useSelectedWorkspace";
export { useReportActiveWorkspace } from "./hooks/useReportActiveWorkspace";
