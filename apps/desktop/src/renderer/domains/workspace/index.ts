/**
 * Workspace Domain public API: projects and the workspaces they group.
 *
 * Exports the commands, lookups, models and the Stores other Domains read.
 */
export { getNavigatorWorkspaceIds } from "./features/navigator/navigatorOrder";
export { ScriptOutputDialog } from "./features/script-output/ScriptOutputDialog";
// UI entry points
export { WorkspaceErrorState } from "./features/workspace-error/WorkspaceErrorState";
export { WorkspaceSettingsView } from "./features/workspace-settings/WorkspaceSettingsView";
export { createWorkspace } from "./mutations/workspaceMutations";
export { refreshWorkspaceLists } from "./queries/workspaceCache";
export {
  getWorkspace,
  getWorkspaces,
  isWorkspaceListLoaded,
  useWorkspace,
  useWorkspaces,
} from "./queries/workspaceLookups";

export {
  type WorkspaceAgentStatus,
  type WorkspaceCreateStep,
  type WorkspaceUnreadTone,
  workspaceStore,
} from "./state/workspaceStore";

export { startClearSelectedUnread } from "./subscriptions/clearSelectedUnread";
export { startWorkspaceStatusCleanup, subscribeClosedWorkspaces } from "./subscriptions/closedWorkspaces";
export { startGitLocalPromotion } from "./subscriptions/gitLocalPromotion";
export { startWorkspaceEventHandlers } from "./subscriptions/workspaceEventHandlers";
export { startWorkspaceListSync } from "./subscriptions/workspaceListSync";
export { startWorkspaceListReloadOnIdentityChange } from "./subscriptions/workspaceScopeReload";

// Projects: a project groups its workspaces (the daemon returns ProjectWithWorkspaces).

export { CreateProjectDialog } from "./features/create-project/CreateProjectDialog";
export { CreateProjectForm } from "./features/create-project/CreateProjectForm";
export { DeleteProjectDialog } from "./features/delete-project/DeleteProjectDialog";
// UI entry points
export { NavigatorView } from "./features/navigator/NavigatorView";
export { ProjectFilter } from "./features/navigator/ProjectFilter";
export { openCreateWorkspace } from "./features/navigator/popups/navigatorPopupStore";
export { AddCommandDialog } from "./features/project-commands/AddCommandDialog";
export { useProjectCommands } from "./features/project-commands/useProjectCommands";
export { ProjectSelector } from "./features/select-workspace/ProjectSelector";
export { WorkspaceSelector } from "./features/select-workspace/WorkspaceSelector";
export { useExternalAppMenu } from "./hooks/useExternalAppMenu";
export { useReportActiveWorkspace } from "./hooks/useReportActiveWorkspace";
export { useSelectedWorkspace } from "./hooks/useSelectedWorkspace";
export {
  getProject,
  getProjectOfWorkspace,
  getProjects,
  isGitProject,
  isProjectsLoaded,
  projectPrimaryWorkspace,
  useIsProjectsLoaded,
  useProject,
  useProjects,
  useSelectableProjects,
  useVisibleProjects,
} from "./queries/projectLookups";
