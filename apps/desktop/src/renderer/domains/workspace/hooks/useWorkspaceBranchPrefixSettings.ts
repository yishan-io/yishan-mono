import { useShallow } from "zustand/react/shallow";
import { workspaceSettingsStore } from "../state/workspaceSettingsStore";

/** Subscribes to the branch prefix settings. */
export function useWorkspaceBranchPrefixSettings() {
  return workspaceSettingsStore(
    useShallow((state) => ({
      prefixMode: state.prefixMode,
      customPrefix: state.customPrefix,
    })),
  );
}
