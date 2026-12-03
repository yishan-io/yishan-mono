import { daemonClient } from "@renderer/transport/daemon";
import type { DiffSource } from "../state/diffSessionStore";

type DiffInput = { workspaceId: string; path: string; source: DiffSource };
type DiffContent = { oldContent: string; newContent: string };

/** Reads both sides of one file's diff. */
export async function readDiff({ workspaceId, path, source }: DiffInput): Promise<DiffContent> {
  if (source.kind === "commit") {
    return daemonClient.call("git.commitDiff", { workspaceId, commitHash: source.commitHash, path });
  }

  if (source.kind === "workspace") return daemonClient.call("file.diff", { workspaceId, path });

  const branchDiff = await daemonClient
    .call("git.branchDiff", { workspaceId, targetBranch: source.targetBranch, path })
    .catch(() => null);
  if (branchDiff && branchDiff.oldContent !== branchDiff.newContent) return branchDiff;
  // Nothing committed differs from the branch: the change is only in the working tree.
  const workspaceDiff = daemonClient.call("file.diff", { workspaceId, path });
  return branchDiff ? workspaceDiff.catch(() => branchDiff) : workspaceDiff;
}
