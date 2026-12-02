import { createContext, useContext } from "react";
import type { ProjectGitChangeItem } from "./ProjectGitChangesList.types";
import type { useProjectGitChangesListInteractions } from "./useProjectGitChangesListInteractions";

/** What the rows of one changes list share. */
export type ChangesListContextValue = {
  readOnly: boolean;
  worktreePath?: string;
  interactions: ReturnType<typeof useProjectGitChangesListInteractions>;
  /** Stages paths, or unstages them when they are in the staged section. */
  toggleStaged: (sectionId: string, paths: string[]) => void;
  revert: (paths: string[]) => void;
  openMenu: (menu: ChangesMenuState) => void;
};

export type ChangesMenuState = {
  file: ProjectGitChangeItem;
  sectionId: string;
  top: number;
  left: number;
};

export const ChangesListContext = createContext<ChangesListContextValue | null>(null);

/** Reads the changes list a row is in. */
export function useChangesList(): ChangesListContextValue {
  const value = useContext(ChangesListContext);
  if (!value) throw new Error("Change rows must be rendered inside a changes list");
  return value;
}
