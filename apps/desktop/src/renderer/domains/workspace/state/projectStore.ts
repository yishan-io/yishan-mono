import {
  DEFAULT_PROJECT_ICON_ID,
  PROJECT_COLOR_PRESETS,
  PROJECT_ICON_IDS,
} from "@renderer/ui/project/projectIconPresets";

/**
 * Project store — the project client preferences.
 *
 * Project data (records, visibility, order) is daemon data in the query cache
 * (projectQueries, read through projectLookups). This store keeps only what
 * the renderer decides itself: the last external app used, per organization
 * (read it through projectLookups).
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import type { ExternalAppId } from "../../../../shared/contracts/externalApps";
import type { WorkspaceStoreOrganizationPreference } from "../projectTypes";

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
  /** Keyed by organization id; "" holds the preferences used without an organization. */
  organizationPreferencesById?: Record<string, WorkspaceStoreOrganizationPreference>;
  setLastUsedExternalAppId: (organizationId: string, appId: ExternalAppId) => void;
};

/** Restores only the client preferences; project data and visibility come from the daemon. */
export function mergeProjectStorePersistence(persisted: unknown, current: ProjectStoreState): ProjectStoreState {
  const { organizationPreferencesById } = (persisted ?? {}) as Partial<ProjectStoreState>;
  return { ...current, organizationPreferencesById };
}

export const projectStore = create<ProjectStoreState>()(
  persist(
    immer((set) => ({
      organizationPreferencesById: undefined,
      setLastUsedExternalAppId: (organizationId, lastUsedExternalAppId) => {
        set((state) => {
          const normalizedOrganizationId = organizationId.trim();
          state.organizationPreferencesById ??= {};
          state.organizationPreferencesById[normalizedOrganizationId] ??= {};
          state.organizationPreferencesById[normalizedOrganizationId].lastUsedExternalAppId = lastUsedExternalAppId;
        });
      },
    })),
    {
      name: "yishan-project-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ organizationPreferencesById: state.organizationPreferencesById }),
      merge: mergeProjectStorePersistence,
    },
  ),
);
