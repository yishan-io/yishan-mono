import { sessionStore } from "@renderer/domains/session";
import { useState } from "react";
import { useWorkspaceNavigatorPersistence } from "./useWorkspaceNavigatorPersistence";
import { EMPTY_FOLD_STATE, type FoldState } from "./workspaceNavigatorPreferences";

export type WorkspaceNavigatorFoldStateResult = {
  foldedProjectIds: string[];
  setFoldedProjectIds: (updater: string[] | ((prev: string[]) => string[])) => void;
  setProjectFolded: (projectId: string, folded: boolean) => void;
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

  const setProjectFolded = (projectId: string, folded: boolean) => {
    setFoldedProjectIds((current) => {
      if (current.includes(projectId) === folded) return current;
      return folded ? [...current, projectId] : current.filter((item) => item !== projectId);
    });
  };

  return { foldedProjectIds: foldState.foldedProjectIds, setFoldedProjectIds, setProjectFolded };
}
