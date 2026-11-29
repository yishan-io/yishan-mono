/**
 * Project Domain public API (Domains plan D6).
 *
 * Exports the stable command surface, project models, and the project Store
 * as the public State API. External code reads with `projectStore.getState()`,
 * subscribes with `projectStore(selector)`, and calls public actions with
 * `projectStore.getState().action()` — imported from this file only.
 */
export { filterVisibleProjects, supportsGitFeatures } from "./projectRules";
export type { WorkspaceProjectRecord, WorkspaceStoreOrganizationPreference } from "./projectTypes";
export { deleteProject, recordLastUsedExternalApp, updateProjectConfig } from "./commands/projectCommands";
export {
  getProjectListPreferences,
  saveWorkspaceOrder,
  setProjectListPreferences,
} from "./daemon/projectDaemonClient";
export type { ProjectListPreference } from "./daemon/projectDaemonClient";
export type { ProjectRecord } from "./api/types";
export { projectStore } from "./state/projectStore";
export {
  getProject,
  getProjectOfWorkspace,
  getProjectSnapshot,
  useProjectSnapshot,
  getProjects,
  getVisibleProjectIds,
  useIsProjectsLoaded,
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

export { captureProjectSnapshotFence } from "./state/projectMutationStore";
export { projectQueries } from "./queries/projectQueries";
export { refreshProjectSnapshot, updateProjectSnapshot } from "./commands/projectSnapshotCache";
export type { ProjectSnapshot } from "./queries/projectKeys";
