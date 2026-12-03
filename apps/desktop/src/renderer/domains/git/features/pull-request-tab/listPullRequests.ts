import { daemonClient } from "@renderer/transport/daemon";
import type { PullRequestHistory } from "@shared/contracts/generated/daemon";

/** One pull request the daemon recorded for a workspace (PR history), with its metadata parsed. */
export type WorkspacePullRequestRecord = Omit<PullRequestHistory, "metadata" | "state"> & {
  /** The daemon stores the state as a string; the PR tracker only writes these three. */
  state: "open" | "closed" | "merged";
  metadata: Record<string, unknown> | null;
};

function toPullRequestRecord(row: PullRequestHistory): WorkspacePullRequestRecord {
  return {
    ...row,
    state: row.state as WorkspacePullRequestRecord["state"],
    metadata: row.metadata ? (JSON.parse(row.metadata) as Record<string, unknown>) : null,
  };
}

/** Lists the pull requests the daemon recorded for one workspace, newest detection first. */
export async function listWorkspacePullRequests(workspaceId: string): Promise<WorkspacePullRequestRecord[]> {
  const { pullRequests } = await daemonClient.call("workspace.listPullRequests", { workspaceId });
  return pullRequests.map(toPullRequestRecord);
}
