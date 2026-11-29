/**
 * Project store — the project client preferences.
 *
 * Project data (records, visibility, order) is daemon data in the query cache
 * (projectQueries, read through projectLookups). This store keeps only what
 * the renderer decides itself: the last external app used, per organization.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import type { ExternalAppId } from "../../../../shared/contracts/externalApps";
import type { WorkspaceStoreOrganizationPreference } from "../projectTypes";
import { DEFAULT_PROJECT_ICON_ID, PROJECT_COLOR_PRESETS, PROJECT_ICON_IDS } from "../ui/projectIconPresets";

/** Picks a random icon for a project being created. */
export function pickRandomProjectIcon(): string {
  const iconId = PROJECT_ICON_IDS[Math.floor(Math.random() * PROJECT_ICON_IDS.length)];
  return iconId ?? DEFAULT_PROJECT_ICON_ID;
}

/** Picks a random color for a project being created. */
export function pickRandomProjectColor(): string {
  const preset = PROJECT_COLOR_PRESETS[Math.floor(Math.random() * PROJECT_COLOR_PRESETS.length)];
  return preset ?? "#1E66F5";
}

export type ProjectStoreState = {
  lastUsedExternalAppId?: ExternalAppId;
  organizationPreferencesById?: Record<string, WorkspaceStoreOrganizationPreference>;
  /** Makes the selected organization's saved preferences the current ones. */
  applyOrganizationPreferences: (organizationId: string) => void;
  setLastUsedExternalAppId: (organizationId: string, appId: ExternalAppId) => void;
};

/** Restores only the client preferences; project data and visibility come from the daemon. */
export function mergeProjectStorePersistence(persisted: unknown, current: ProjectStoreState): ProjectStoreState {
  const { lastUsedExternalAppId, organizationPreferencesById } = (persisted ?? {}) as Partial<ProjectStoreState>;
  return { ...current, lastUsedExternalAppId, organizationPreferencesById };
}

export const projectStore = create<ProjectStoreState>()(
  persist(
    immer((set) => ({
      lastUsedExternalAppId: undefined,
      organizationPreferencesById: undefined,
      applyOrganizationPreferences: (organizationId) => {
        set((state) => {
          state.lastUsedExternalAppId =
            state.organizationPreferencesById?.[organizationId.trim()]?.lastUsedExternalAppId;
        });
      },
      setLastUsedExternalAppId: (organizationId, lastUsedExternalAppId) => {
        set((state) => {
          state.lastUsedExternalAppId = lastUsedExternalAppId;

          const normalizedOrganizationId = organizationId.trim();
          if (!normalizedOrganizationId) {
            return;
          }

          state.organizationPreferencesById ??= {};
          state.organizationPreferencesById[normalizedOrganizationId] ??= {};
          state.organizationPreferencesById[normalizedOrganizationId].lastUsedExternalAppId = lastUsedExternalAppId;
        });
      },
    })),
    {
      name: "yishan-project-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        lastUsedExternalAppId: state.lastUsedExternalAppId,
        organizationPreferencesById: state.organizationPreferencesById,
      }),
      merge: mergeProjectStorePersistence,
    },
  ),
);
