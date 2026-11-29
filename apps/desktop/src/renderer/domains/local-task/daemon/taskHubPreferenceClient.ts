import { preferencesClient } from "@renderer/rpc";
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

/** Task Hub's concrete preference boundary over the local preference RPC. */
export const taskHubPreferenceClient = {
  async load(organizationId: string): Promise<TaskHubFilterPreference> {
    const response = await preferencesClient.get<TaskHubFilterPreference>(organizationId, FILTER_KEY);
    return response.found ? response.value : { isInitialized: false, filters: {} };
  },
  async save(organizationId: string, filters: LocalTaskFilters): Promise<TaskHubFilterPreference> {
    const response = await preferencesClient.set(organizationId, FILTER_KEY, {
      isInitialized: true,
      filters: pickStoredFilters(filters),
    });
    return response.value;
  },
};
