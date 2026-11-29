import { getProjects, getVisibleProjectIds, projectQueries, projectStore } from "@renderer/domains/project";
import { type QueryScope, getQueryScope } from "@renderer/domains/session";
import { workbenchNavigationStore } from "@renderer/domains/workbench";
import { getWorkspaces, workspaceQueries } from "@renderer/domains/workspace";
import { fetchLatestQuery } from "@renderer/queryClient";
import { CancelledError } from "@tanstack/react-query";
import { resolveSnapshotSelection } from "./snapshotReconciler";

/**
 * WorkspaceSnapshotFlow — the shared workspace-snapshot load.
 *
 * Fetches the projects (with their workspaces) and the local folders into
 * the query cache, where the lookups read them, then keeps the navigation
 * selection valid. What follows from the list changing (tab cleanup, create
 * progress) is the workspace list subscription's job (startWorkspaceListSync).
 *
 * Each load cancels a load still in flight, so the latest request wins, and a
 * local write cancels it too, so a load never overwrites a newer write.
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
  const scope = getQueryScope();
  let outcome: "applied" | "error" | "skipped" = "skipped";
  let reason = "not-started";
  // Null distinguishes a load not finished from an authoritative empty snapshot.
  let fetchedProjectCount: number | null = null;
  let fetchedWorkspaceCount: number | null = null;

  try {
    const [snapshot] = await Promise.all([
      fetchLatestQuery(projectQueries.listWithWorkspaces(scope)),
      fetchLatestQuery(workspaceQueries.localFolders(scope)),
    ]);
    fetchedProjectCount = snapshot.projects.length;
    fetchedWorkspaceCount = snapshot.workspaces.length;
    // The data is cached for its own scope; the selection belongs to the current one.
    if (!sameScope(scope, getQueryScope())) {
      reason = "scope-changed";
      return;
    }

    if (scope.organizationId) projectStore.getState().applyOrganizationPreferences(scope.organizationId);
    const navigation = workbenchNavigationStore.getState();
    const selection = resolveSnapshotSelection({
      projects: getProjects(),
      workspaces: getWorkspaces(),
      visibleProjectIds: getVisibleProjectIds(),
      previousSelectedProjectId: navigation.activeProjectId,
      previousSelectedWorkspaceId: navigation.activeWorkspaceId,
    });
    navigation.setActiveProjectId(selection.selectedProjectId);
    navigation.setActiveWorkspaceId(selection.selectedWorkspaceId);

    outcome = "applied";
    reason = scope.organizationId ? "snapshot-applied" : "local-folders-only";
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
    if (options?.diagnostics) {
      const projects = getProjects();
      const displayProjectIds = getVisibleProjectIds();
      console.info("Workspace snapshot diagnostics", {
        requestId,
        outcome,
        reason,
        fetchedProjectCount,
        fetchedWorkspaceCount,
        storeProjectCount: projects.length,
        storeWorkspaceCount: getWorkspaces().length,
        displayedProjectCount: projects.filter((project) => displayProjectIds.includes(project.id)).length,
      });
    }
  }
}
