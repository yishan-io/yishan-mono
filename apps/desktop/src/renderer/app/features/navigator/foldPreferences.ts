import type { ProjectListPreference } from "@renderer/domains/workspace";

export type FoldState = {
  foldedProjectIds: string[];
};

export const EMPTY_FOLD_STATE: FoldState = { foldedProjectIds: [] };

export const PUSH_DEBOUNCE_MS = 500;
export const FETCH_RETRY_BASE_MS = 1000;
export const FETCH_RETRY_MAX_MS = 8000;

/** Reads the fold state from a persisted preference. */
export function foldStateFromPreferences(preferences: ProjectListPreference): FoldState {
  return { foldedProjectIds: preferences.by_project.foldedProjectIds };
}

/** Builds a serializable signature so no-op pushes can be skipped. */
export function buildFoldSignature(foldState: FoldState): string {
  return JSON.stringify(foldState);
}

/** Builds the daemon payload from the fold state. */
export function buildPushPayload(foldState: FoldState): ProjectListPreference {
  return { version: 1, by_project: { foldedProjectIds: foldState.foldedProjectIds } };
}
