import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { useWorkspaceStore } from "@/state/workspaceStore";
import { pickProjectId } from "@/workspaces/pickProjectId";
import { projectsQueryOptions } from "@/workspaces/queries";

/** The computer's visible projects and the one a per-project list shows; it starts at the shown workspace's project. */
export function useProjectChoice(nodeId: string) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const workspaceId = useWorkspaceStore((state) => state.workspaceId);
  const query = useQuery(projectsQueryOptions(nodeId));
  const projects = useMemo(() => (query.data ?? []).filter((project) => !project.hidden), [query.data]);
  const currentProjectId =
    projects.find((project) => project.workspaces.some((workspace) => workspace.id === workspaceId))?.id ?? null;
  const projectId = pickProjectId(
    projects.map((project) => project.id),
    pickedId,
    currentProjectId,
  );
  return { projects, projectId, pickProject: setPickedId, isPending: query.isPending, error: query.error };
}
