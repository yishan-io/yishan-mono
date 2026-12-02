import { createContext, useContext } from "react";
import type { GitChangeFile } from "../../changes/gitChangeSections";
import type { useChangesInteractions } from "./useChangesInteractions";

/** What the rows of one changes list share. */
export type ChangesListContextValue = {
  readOnly: boolean;
  worktreePath?: string;
  interactions: ReturnType<typeof useChangesInteractions>;
  /** Stages paths, or unstages them when they are in the staged section. */
  toggleStaged: (sectionId: string, paths: string[]) => void;
  revert: (paths: string[]) => void;
  openMenu: (menu: ChangesMenuState) => void;
};

export type ChangesMenuState = {
  file: GitChangeFile;
  sectionId: string;
  top: number;
  left: number;
};

export const ChangesListContext = createContext<ChangesListContextValue | null>(null);

/** Reads the changes list a row is in. */
export function useChangesListContext(): ChangesListContextValue {
  const value = useContext(ChangesListContext);
  if (!value) throw new Error("Change rows must be rendered inside a changes list");
  return value;
}
