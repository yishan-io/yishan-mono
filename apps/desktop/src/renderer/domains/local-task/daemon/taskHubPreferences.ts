import { daemonClient } from "@renderer/transport/daemon";
import type { LocalTaskFilters } from "../localTaskTypes";

const FILTER_KEY = "task.filter";

/** The stored Task Hub filters, including the distinction between absent and saved defaults. */
export interface TaskHubFilterPreference {
  isInitialized: boolean;
  filters: LocalTaskFilters;
}

const STORED_FILTER_FIELDS = ["projectId", "workspaceId", "status", "priority", "tags", "tagIds"] as const;

/** Keeps only the stored filter fields; callers may pass memory-only ones such as the search query. */
function pickStoredFilters(filters: LocalTaskFilters): LocalTaskFilters {
  const stored: Record<string, unknown> = {};
  for (const field of STORED_FILTER_FIELDS) {
    if (filters[field] !== undefined) stored[field] = filters[field];
  }
  return stored as LocalTaskFilters;
}

/** Loads one organization's stored filters. */
export async function loadTaskHubPreference(organizationId: string): Promise<TaskHubFilterPreference> {
  // The daemon stores the value as opaque JSON, so its shape is not guaranteed: a value a
  // previous version wrote, or null, falls back to no stored filters.
  const response = await daemonClient.call("preferences.get", { scope: organizationId, key: FILTER_KEY });
  const value = response.value as Partial<TaskHubFilterPreference> | null | undefined;
  const filters = value?.filters;
  if (!filters || typeof filters !== "object") return { isInitialized: false, filters: {} };
  return { isInitialized: value?.isInitialized === true, filters };
}

/** Saves one organization's filters. */
export async function saveTaskHubPreference(
  organizationId: string,
  filters: LocalTaskFilters,
): Promise<TaskHubFilterPreference> {
  const response = await daemonClient.call("preferences.set", {
    scope: organizationId,
    key: FILTER_KEY,
    value: { isInitialized: true, filters: pickStoredFilters(filters) },
  });
  return response.value as TaskHubFilterPreference;
}
