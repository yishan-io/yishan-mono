import type { DaemonClient } from "../daemon/client";
import type { GitCommitFile, GitDiffContent } from "../daemon/generated";
import { type GitChangeKind, type GitChangeSections, normalizeGitChangePath } from "./changeSections";

/** Which change of a file a diff shows: the working tree, one commit, or everything since the target branch. */
export type DiffSource =
  | { kind: "workspace" }
  | { kind: "commit"; commitHash: string }
  | { kind: "branch"; targetBranch: string };

/** Maps a git --name-status letter to a GitChangeKind. */
export function gitStatusToChangeKind(status: string): GitChangeKind {
  if (status === "A") return "added";
  if (status === "D") return "deleted";
  if (status === "R" || status === "C") return "renamed";
  return "modified";
}

/** The files the branch changed, followed by those only changed in the working tree. */
export function mergeUncommittedFiles(committed: GitCommitFile[], sections: GitChangeSections): GitCommitFile[] {
  const byPath = new Map<string, GitCommitFile>();
  for (const file of committed) {
    const path = normalizeGitChangePath(file.path);
    if (path) byPath.set(path, { ...file, path });
  }

  for (const { path } of [...sections.staged, ...sections.unstaged, ...sections.untracked]) {
    if (!byPath.has(path)) byPath.set(path, { path, status: "M" });
  }
  return [...byPath.values()];
}

type DiffInput = { workspaceId: string; path: string; source: DiffSource };

/** Reads both sides of one file's diff. */
export async function readFileDiff(client: Pick<DaemonClient, "call">, input: DiffInput): Promise<GitDiffContent> {
  const { workspaceId, path, source } = input;
  if (source.kind === "commit") {
    return client.call("git.commitDiff", { workspaceId, commitHash: source.commitHash, path });
  }

  if (source.kind === "workspace") return client.call("file.diff", { workspaceId, path });

  const branchDiff = await client
    .call("git.branchDiff", { workspaceId, targetBranch: source.targetBranch, path })
    .catch(() => null);
  if (branchDiff && branchDiff.oldContent !== branchDiff.newContent) return branchDiff;
  // Nothing committed differs from the branch: the change is only in the working tree.
  const workspaceDiff = client.call("file.diff", { workspaceId, path });
  return branchDiff ? workspaceDiff.catch(() => branchDiff) : workspaceDiff;
}
