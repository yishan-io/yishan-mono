import { useState } from "react";

/** The projects the user folded in the navigator. A restart unfolds them all. */
export function useFoldedProjects() {
  const [foldedProjectIds, setFoldedProjectIds] = useState<string[]>([]);

  const setProjectFolded = (projectId: string, folded: boolean) => {
    setFoldedProjectIds((current) => {
      if (current.includes(projectId) === folded) return current;
      return folded ? [...current, projectId] : current.filter((id) => id !== projectId);
    });
  };

  return { foldedProjectIds, setProjectFolded };
}
