import { daemonClient } from "@renderer/transport/daemon";

/** Left-pane project order/fold state (order hints; missing ids are last). */
export type ProjectListModePreference = {
  foldedProjectIds: string[];
};

/**
 * One org's persisted left-pane fold state, versioned for forward
 * compatibility. Project and workspace order live on the daemon rows.
 */
export type ProjectListPreference = {
  version: number;
  by_project: ProjectListModePreference;
};

const PREFERENCE_KEY = "project.navigator";
const EMPTY_LIST_PREFERENCE: ProjectListPreference = { version: 1, by_project: { foldedProjectIds: [] } };

/** Loads one organization's project-list fold preferences from the daemon. */
export async function getProjectListPreferences(organizationId: string): Promise<ProjectListPreference> {
  // The daemon stores the value as opaque JSON, so its shape is not guaranteed: a value a
  // previous version wrote, or null, falls back to the empty preference.
  const response = await daemonClient.call("preferences.get", { scope: organizationId, key: PREFERENCE_KEY });
  const value = response.value as Partial<ProjectListPreference> | null | undefined;
  const foldedProjectIds = value?.by_project?.foldedProjectIds;
  if (!Array.isArray(foldedProjectIds)) return EMPTY_LIST_PREFERENCE;
  return { version: 1, by_project: { foldedProjectIds } };
}

/** Persists one organization's project-list order/fold preferences to the daemon. */
export async function setProjectListPreferences(
  organizationId: string,
  preferences: ProjectListPreference,
): Promise<ProjectListPreference> {
  const response = await daemonClient.call("preferences.set", {
    scope: organizationId,
    key: PREFERENCE_KEY,
    value: preferences,
  });
  return response.value as ProjectListPreference;
}
