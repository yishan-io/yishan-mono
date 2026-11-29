import {
  captureProjectSnapshotFence,
  getProjects,
  getVisibleProjectIds,
  projectQueries,
  projectStore,
} from "@renderer/domains/project";
import { type QueryScope, getQueryScope, sessionStore } from "@renderer/domains/session";
import { workbenchNavigationStore } from "@renderer/domains/workbench";
import {
  restoreFolderSelectionIfNeeded,
  syncTabStoreWithWorkspace,
  workspaceCreateProgressStore,
  workspaceQueries,
  workspaceStore,
} from "@renderer/domains/workspace";
import { fetchLatestQuery } from "@renderer/queryClient";
import { CancelledError } from "@tanstack/react-query";
import { resolveSnapshotSelection } from "./snapshotReconciler";

/**
 * WorkspaceSnapshotFlow — the shared workspace-snapshot load.
 *
 * Fetches the project list (with workspaces) and the local folders through
 * their domain queries, reconciles them with the current stores, applies the
 * result, reconciles in-flight create progress and syncs tab state. The
 * daemon opens every live workspace and folder itself at start.
 *
 * Each load cancels a load still in flight, so the latest request wins. A
 * load is dropped when the scope (user, daemon, organization) changes while
 * it runs, even if it changes back, and when it overlaps a project write
 * (captureProjectSnapshotFence): the stores hold the write's result, which the
 * load's data predates.
 *
 * Callers: startup, the left pane's refresh, and the workspace backend event
 * handlers (snapshot invalidation, create completion, state change, daemon
 * reconnect).
 */

let loadCount = 0;

const sameScope = (a: QueryScope, b: QueryScope) =>
  a.userId === b.userId && a.daemonId === b.daemonId && a.organizationId === b.organizationId;

/** Loads the latest snapshot; callers may opt into diagnostics and rethrowing errors (background loads swallow them). */
export async function loadWorkspaceSnapshot(options?: {
  diagnostics?: boolean;
  throwOnError?: boolean;
}): Promise<void> {
  const requestId = ++loadCount;
  const isMutationFenceCurrent = captureProjectSnapshotFence();
  const scope = getQueryScope();
  let outcome: "applied" | "error" | "skipped" = "skipped";
  let stage = "projects";
  let reason = "not-started";
  // Null distinguishes a stage not reached from an authoritative empty snapshot.
  let fetchedProjectCount: number | null = null;
  let fetchedWorkspaceCount: number | null = null;
  let scopeChanged = false;
  const unsubscribe = sessionStore.subscribe(() => {
    if (!sameScope(scope, getQueryScope())) scopeChanged = true;
  });
  const isCurrentScope = () => !scopeChanged && sameScope(scope, getQueryScope());
  const canApply = () => {
    if (!isCurrentScope()) {
      reason = "scope-changed";
      return false;
    }
    if (!isMutationFenceCurrent()) {
      reason = "project-mutation";
      return false;
    }
    return true;
  };
  const previousWorkspaces = workspaceStore.getState().workspaces;
  const previousSelectedWorkspaceId = workbenchNavigationStore.getState().activeWorkspaceId;
  const organizationId = scope.organizationId;

  try {
    // A load that starts during a project write would only be dropped later.
    if (!canApply()) return;
    const [snapshot, daemonFolders] = await Promise.all([
      fetchLatestQuery(projectQueries.listWithWorkspaces(scope)),
      fetchLatestQuery(workspaceQueries.localFolders(scope)),
    ]);
    fetchedProjectCount = snapshot.projects.length;
    fetchedWorkspaceCount = snapshot.workspaces.length;
    if (!canApply()) return;

    if (organizationId) {
      stage = "apply-stores";
      projectStore.getState().applyOrganizationPreferences(organizationId);
      workspaceStore.getState().load(organizationId, snapshot.workspaces);
      // The selection lives in the Workbench navigation store.
      const selection = resolveSnapshotSelection({
        projects: snapshot.projects,
        workspaces: snapshot.workspaces,
        visibleProjectIds: getVisibleProjectIds(),
        previousSelectedProjectId: workbenchNavigationStore.getState().activeProjectId,
        previousSelectedWorkspaceId: workbenchNavigationStore.getState().activeWorkspaceId,
      });
      workbenchNavigationStore.getState().setActiveProjectId(selection.selectedProjectId);
      workbenchNavigationStore.getState().setActiveWorkspaceId(selection.selectedWorkspaceId);
    } else {
      stage = "apply-empty-workspaces";
      workspaceStore.getState().load("", []);
    }

    stage = "local-folders";
    workspaceStore.getState().loadLocalFolders(daemonFolders);
    restoreFolderSelectionIfNeeded(previousWorkspaces, previousSelectedWorkspaceId);

    if (organizationId) {
      stage = "create-progress";
      workspaceCreateProgressStore
        .getState()
        .reconcileHydratedWorkspaceCreateProgress(workspaceStore.getState().workspaces);
    }
    stage = "sync-tabs";
    await syncTabStoreWithWorkspace(previousWorkspaces);
    if (!isCurrentScope()) {
      reason = "scope-changed";
      return;
    }

    outcome = "applied";
    stage = "complete";
    reason = organizationId ? "snapshot-applied" : "local-folders-only";
  } catch (error) {
    if (error instanceof CancelledError) {
      reason = "request-superseded";
      return;
    }
    outcome = "error";
    reason = "exception";
    console.error("Failed to load workspace snapshot", error);
    if (options?.throwOnError) throw error;
  } finally {
    unsubscribe();
    if (options?.diagnostics) {
      const projects = getProjects();
      const displayProjectIds = getVisibleProjectIds();
      console.info("Workspace snapshot diagnostics", {
        requestId,
        outcome,
        stage,
        reason,
        fetchedProjectCount,
        fetchedWorkspaceCount,
        storeProjectCount: projects.length,
        storeWorkspaceCount: workspaceStore.getState().workspaces.length,
        displayedProjectCount: projects.filter((project) => displayProjectIds.includes(project.id)).length,
      });
    }
  }
}
