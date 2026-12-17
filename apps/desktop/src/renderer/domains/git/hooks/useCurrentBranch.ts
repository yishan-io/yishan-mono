import { useQuery } from "@tanstack/react-query";
import { branchQueries } from "../queries/branchQueries";

/** The branch a workspace has checked out now; empty while it loads, or for a folder without git. */
export function useCurrentBranch(workspaceId: string | undefined): string {
  const { data = "" } = useQuery(branchQueries.current(workspaceId));
  return data.trim();
}
