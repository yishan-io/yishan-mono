import type { QueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type { LocalTaskListParams } from "@shared/contracts/generated/daemon";
import {
  HUB_FILTER_PREFERENCE,
  localTaskKeys,
  localTaskQueries,
  normalizeHubFilters,
} from "../queries/localTaskQueries";

/** A replacement or an intent evaluated after earlier queued writes and hydration. */
export type TaskHubFilterIntent = LocalTaskListParams | ((current: LocalTaskListParams) => LocalTaskListParams);

const STORED_FILTER_FIELDS = ["projectId", "workspaceId", "status", "priority", "tags", "tagIds"] as const;

/**
 * Applies a filter intent. With an organization only the filters the daemon
 * acknowledged are published; without one they stay in memory.
 */
export async function setLocalTaskHubFilters(scope: QueryScope, intent: TaskHubFilterIntent): Promise<void> {
  const filtersKey = localTaskKeys.hubFilters(scope);
  const current = await rendererQueryClient.ensureQueryData(localTaskQueries.hubFilters(scope));
  const next = typeof intent === "function" ? intent(current) : intent;
  if (next === current) return;

  if (!scope.organizationId) {
    rendererQueryClient.setQueryData(filtersKey, normalizeHubFilters(next));
    return;
  }
  const { value } = await daemonClient.call("preferences.set", {
    scope: scope.organizationId,
    key: HUB_FILTER_PREFERENCE,
    value: { isInitialized: true, filters: pickStoredFilters(normalizeHubFilters(next)) },
  });
  rendererQueryClient.setQueryData(
    filtersKey,
    normalizeHubFilters((value as { filters: LocalTaskListParams }).filters),
  );
}

/** Keeps only the stored filter fields. */
function pickStoredFilters(filters: LocalTaskListParams): LocalTaskListParams {
  const stored: Record<string, unknown> = {};
  for (const field of STORED_FILTER_FIELDS) {
    if (filters[field] !== undefined) stored[field] = filters[field];
  }
  return stored as LocalTaskListParams;
}
