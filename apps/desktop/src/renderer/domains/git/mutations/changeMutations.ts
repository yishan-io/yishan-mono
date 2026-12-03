import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { changeQueries } from "../queries/changeQueries";

type Method = "git.track" | "git.unstage" | "git.revert";

async function changePaths(method: Method, workspaceId: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  await daemonClient.call(method, { workspaceId, paths });
  await rendererQueryClient.invalidateQueries({ queryKey: changeQueries.key(workspaceId) });
}

export const stagePaths = (workspaceId: string, paths: string[]) => changePaths("git.track", workspaceId, paths);
export const unstagePaths = (workspaceId: string, paths: string[]) => changePaths("git.unstage", workspaceId, paths);
export const revertPaths = (workspaceId: string, paths: string[]) => changePaths("git.revert", workspaceId, paths);
