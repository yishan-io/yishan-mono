import { sessionStore } from "@renderer/domains/session";
import { useState } from "react";
import { useWorkspaceNavigatorPersistence } from "./useWorkspaceNavigatorPersistence";
import { EMPTY_FOLD_STATE, type FoldState } from "./workspaceNavigatorPreferences";

export type WorkspaceNavigatorFoldStateResult = {
  foldedProjectIds: string[];
  setFoldedProjectIds: (updater: string[] | ((prev: string[]) => string[])) => void;
  toggleProjectFold: (projectId: string) => void;
};

/**
 * Owns the left-pane project fold state and persists it per organization via
 * useWorkspaceNavigatorPersistence. Project and workspace order come from the
 * daemon's list order.
 */
export function useWorkspaceNavigatorFoldState(): WorkspaceNavigatorFoldStateResult {
  const selectedOrganizationId = sessionStore((state) => state.selectedOrganizationId) ?? "";
  const [foldState, setFoldState] = useState<FoldState>(EMPTY_FOLD_STATE);

  useWorkspaceNavigatorPersistence({ organizationId: selectedOrganizationId, foldState, setFoldState });

  const setFoldedProjectIds = (updater: string[] | ((prev: string[]) => string[])) => {
    setFoldState((current) => ({
      ...current,
      foldedProjectIds: typeof updater === "function" ? updater(current.foldedProjectIds) : updater,
    }));
  };

  const toggleProjectFold = (projectId: string) => {
    setFoldedProjectIds((current) =>
      current.includes(projectId) ? current.filter((item) => item !== projectId) : [...current, projectId],
    );
  };

  return { foldedProjectIds: foldState.foldedProjectIds, setFoldedProjectIds, toggleProjectFold };
}
