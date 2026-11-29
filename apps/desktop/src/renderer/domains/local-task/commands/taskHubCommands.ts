import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { taskHubPreferenceClient } from "../daemon/taskHubPreferenceClient";
import type { LocalTaskFilters } from "../localTaskTypes";
import { localTaskKeys, localTaskQueries, normalizeHubFilters } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";
import { runLocalTaskMutation } from "./runLocalTaskMutation";

/** A replacement or an intent evaluated after earlier queued writes and hydration. */
export type TaskHubFilterIntent = LocalTaskFilters | ((current: LocalTaskFilters) => LocalTaskFilters);

/**
 * Applies a filter intent. Writes of one scope run one at a time, so each
 * intent sees the result of the one before it. With an organization only the
 * daemon-acknowledged filters are published; without one they stay in memory.
 */
export async function setLocalTaskHubFilters(intent: TaskHubFilterIntent): Promise<void> {
  const scope = getQueryScope();
  const filtersKey = localTaskKeys.hubFilters(scope);
  const save = runLocalTaskMutation(async () => {
    const current = await rendererQueryClient.ensureQueryData(localTaskQueries.hubFilters(scope));
    const next = typeof intent === "function" ? intent(current) : intent;
    if (next === current) return;
    if (!scope.organizationId) {
      rendererQueryClient.setQueryData(filtersKey, normalizeHubFilters(next));
      return;
    }
    const saved = await taskHubPreferenceClient.save(scope.organizationId, normalizeHubFilters(next));
    rendererQueryClient.setQueryData(filtersKey, normalizeHubFilters(saved.filters));
  }, JSON.stringify(filtersKey));
  // A failed save keeps the previous filters and shows as the shared mutation error.
  await save.catch((error: unknown) => console.error("Failed to save Task Hub filters", error));
}

/** Keeps search text memory-only; the hub query follows it. */
export function setLocalTaskHubSearchQuery(query: string): void {
  localTaskStore.getState().setHubSearchQuery(query);
}

/** Reloads the saved filters after a tag merge or deletion; the daemon rewrites the stored tag IDs. */
export async function reconcileTaskHubTagFilter(): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.hubFilters(getQueryScope()) });
}
