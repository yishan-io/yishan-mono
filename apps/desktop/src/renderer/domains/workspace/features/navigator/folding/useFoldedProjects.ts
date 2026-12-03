import { sessionStore } from "@renderer/domains/session";
import { useState } from "react";
import { useSaveFolding } from "./useSaveFolding";

/** The projects the user folded in the navigator, saved per organization. */
export function useFoldedProjects() {
  const organizationId = sessionStore((state) => state.selectedOrganizationId)?.trim() ?? "";
  const [foldedProjectIds, setFoldedProjectIds] = useState<string[]>([]);

  useSaveFolding(organizationId, foldedProjectIds, setFoldedProjectIds);

  const setProjectFolded = (projectId: string, folded: boolean) => {
    setFoldedProjectIds((current) => {
      if (current.includes(projectId) === folded) return current;
      return folded ? [...current, projectId] : current.filter((id) => id !== projectId);
    });
  };

  return { foldedProjectIds, setProjectFolded };
}
