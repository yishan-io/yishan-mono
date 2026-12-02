import { sessionStore } from "@renderer/domains/session";
import { useState } from "react";
import { EMPTY_FOLD_STATE, type FoldState } from "./foldPreferences";
import { useFoldPersistence } from "./useFoldPersistence";

export type FoldStateResult = {
  foldedProjectIds: string[];
  setFoldedProjectIds: (updater: string[] | ((prev: string[]) => string[])) => void;
  setProjectFolded: (projectId: string, folded: boolean) => void;
};

/**
 * Owns the left-pane project fold state and persists it per organization via
 * useFoldPersistence. Project and workspace order come from the
 * daemon's list order.
 */
export function useFoldState(): FoldStateResult {
  const selectedOrganizationId = sessionStore((state) => state.selectedOrganizationId) ?? "";
  const [foldState, setFoldState] = useState<FoldState>(EMPTY_FOLD_STATE);

  useFoldPersistence({ organizationId: selectedOrganizationId, foldState, setFoldState });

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
