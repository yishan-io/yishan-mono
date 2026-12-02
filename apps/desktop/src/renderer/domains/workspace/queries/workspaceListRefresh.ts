import { getQueryScope } from "@renderer/domains/session";
import { fetchLatestQuery } from "@renderer/query/queryClient";
import { CancelledError } from "@tanstack/react-query";
import { refreshProjects } from "../commands/projectCache";
import { workspaceQueries } from "./workspaceQueries";

/**
 * Refetches the two lists the workspace list is made of: the projects with
 * their workspaces, and the local folders. A refresh cancels one still in
 * flight (the latest wins), and a local write cancels it too, so a refresh
 * never overwrites a newer write; a cancelled refresh resolves quietly.
 * What follows from the list changing (selection, tab cleanup, create
 * progress) is workspaceListSync's job.
 */
export async function refreshWorkspaceLists(): Promise<void> {
  try {
    await Promise.all([refreshProjects(), fetchLatestQuery(workspaceQueries.localFolders(getQueryScope()))]);
  } catch (error) {
    if (error instanceof CancelledError) return;
    throw error;
  }
}
