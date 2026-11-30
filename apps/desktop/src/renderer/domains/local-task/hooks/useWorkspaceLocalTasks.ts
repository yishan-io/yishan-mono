import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { localTaskQueries } from "../queries/localTaskQueries";

/** The tasks linked to a workspace and its link history. */
export function useWorkspaceLocalTasks(workspaceId: string) {
  return useQuery(localTaskQueries.workspace(useQueryScope(), workspaceId));
}

/** Tasks that can be linked to the workspace; refetched each time the picker opens. */
export function useLocalTaskLinkCandidates(workspaceId: string, open: boolean) {
  return useQuery({ ...localTaskQueries.linkCandidates(useQueryScope(), workspaceId), enabled: open, staleTime: 0 });
}
