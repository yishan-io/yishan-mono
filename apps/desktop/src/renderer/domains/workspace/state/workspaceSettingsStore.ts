import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import {
  DEFAULT_GIT_BRANCH_PREFIX_MODE,
  type GitBranchPrefixMode,
  normalizeGitBranchPrefixSegment,
  resolveGitBranchPrefix,
} from "../naming/branchPrefix";

export const WORKSPACE_SETTINGS_STORE_STORAGE_KEY = "yishan-workspace-settings-store";

export {
  DEFAULT_GIT_BRANCH_PREFIX_MODE,
  type GitBranchPrefixMode,
  normalizeGitBranchPrefixSegment,
  resolveGitBranchPrefix,
} from "../naming/branchPrefix";

export type WorkspaceSettingsStoreState = {
  isDefaultContextEnabled: boolean;
  prefixMode: GitBranchPrefixMode;
  customPrefix: string;
  setDefaultContextEnabled: (isDefaultContextEnabled: boolean) => void;
  setPrefixMode: (prefixMode: GitBranchPrefixMode) => void;
  setCustomPrefix: (customPrefix: string) => void;
};

type WorkspaceSettingsStorePersistedState = {
  isDefaultContextEnabled: boolean;
  prefixMode: GitBranchPrefixMode;
  customPrefix: string;
};

/** Stores persisted workspace-level preferences used when creating and managing workspaces. */
export const workspaceSettingsStore = create<WorkspaceSettingsStoreState>()(
  persist(
    immer((set) => ({
      isDefaultContextEnabled: true,
      prefixMode: DEFAULT_GIT_BRANCH_PREFIX_MODE,
      customPrefix: "",
      setDefaultContextEnabled: (isDefaultContextEnabled) => {
        set({ isDefaultContextEnabled });
      },
      setPrefixMode: (prefixMode) => {
        set({ prefixMode });
      },
      setCustomPrefix: (customPrefix) => {
        set({ customPrefix });
      },
    })),
    {
      name: WORKSPACE_SETTINGS_STORE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): WorkspaceSettingsStorePersistedState => ({
        isDefaultContextEnabled: state.isDefaultContextEnabled,
        prefixMode: state.prefixMode,
        customPrefix: state.customPrefix,
      }),
    },
  ),
);
