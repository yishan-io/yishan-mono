import { type DaemonRequest, request } from "@renderer/rpc";

export type GitWorktreeInput = {
  workspaceId: string;
};

export type GitInspectInput = {
  workspaceId: string;
};

export type GitInspectPathInput = {
  path: string;
};

export type GitPathsInput = {
  workspaceId: string;
  relativePaths: string[];
};

export type GitCommitInput = {
  workspaceId: string;
  message: string;
  amend?: boolean;
  signoff?: boolean;
};

export type GitTargetBranchInput = {
  workspaceId: string;
  targetBranch: string;
};

export type GitCommitDiffInput = {
  workspaceId: string;
  commitHash: string;
  relativePath: string;
};

export type GitBranchDiffInput = {
  workspaceId: string;
  targetBranch: string;
  relativePath: string;
};

export type GitRenameBranchInput = {
  workspaceId: string;
  nextBranch: string;
};

export type GitPrMergeInput = {
  workspaceId: string;
  prNumber: number;
  method?: "merge" | "squash" | "rebase";
  deleteBranch?: boolean;
};

export type GitPrCloseInput = {
  workspaceId: string;
  prNumber: number;
};

export type GitChange = {
  path: string;
  kind: string;
  additions: number;
  deletions: number;
};

export type GitChangesBySection = {
  unstaged: GitChange[];
  staged: GitChange[];
  untracked: GitChange[];
};

export type GitStatusOperationResponse = {
  tracked?: boolean;
  unstaged?: boolean;
  reverted?: boolean;
  renamed?: boolean;
};

export type GitInspectResponse = {
  isGitRepository: boolean;
  repositoryRoot?: string;
  remoteUrl?: string;
  currentBranch?: string;
};

export type GitBranchStatusResponse = {
  hasUpstream: boolean;
  aheadCount: number;
};

export type GitCommitFile = {
  path: string;
  oldPath?: string;
  status: string; // "A" | "M" | "D" | "R" | "C" | ...
};

export type GitCommit = {
  hash: string;
  shortHash: string;
  authorName: string;
  committedAt: string;
  subject: string;
  changedFiles: GitCommitFile[];
};

export type GitCommitComparisonResponse = {
  currentBranch: string;
  targetBranch: string;
  allChangedFiles: GitCommitFile[];
  commits: GitCommit[];
};

export type GitBranchDiffSummaryResponse = {
  fileCount: number;
  additions: number;
  deletions: number;
  files: string[];
};

export type GitDiffContentResponse = {
  oldContent: string;
  newContent: string;
};

export type GitBranchListResponse = {
  currentBranch: string;
  branches: string[];
  localBranches?: string[];
  remoteBranches?: string[];
  worktreeBranches?: string[];
};

/** Git namespace methods for the daemon RPC client. Inputs and results are trusted as typed. */
export class DaemonGitClient {
  constructor(private readonly invoke: DaemonRequest) {}

  listChanges({ workspaceId }: GitWorktreeInput): Promise<GitChangesBySection> {
    return this.invoke("git.listChanges", { workspaceId });
  }

  inspect({ workspaceId }: GitInspectInput): Promise<GitInspectResponse> {
    return this.invoke("git.inspect", { workspaceId });
  }

  inspectPath({ path }: GitInspectPathInput): Promise<GitInspectResponse> {
    return this.invoke("git.inspectPath", { path });
  }

  trackChanges({ workspaceId, relativePaths }: GitPathsInput): Promise<GitStatusOperationResponse> {
    return this.invoke("git.track", { workspaceId, paths: relativePaths });
  }

  unstageChanges({ workspaceId, relativePaths }: GitPathsInput): Promise<GitStatusOperationResponse> {
    return this.invoke("git.unstage", { workspaceId, paths: relativePaths });
  }

  revertChanges({ workspaceId, relativePaths }: GitPathsInput): Promise<GitStatusOperationResponse> {
    return this.invoke("git.revert", { workspaceId, paths: relativePaths });
  }

  commitChanges({ workspaceId, message, amend, signoff }: GitCommitInput): Promise<string> {
    return this.invoke("git.commit", { workspaceId, message, amend, signoff });
  }

  getBranchStatus({ workspaceId }: GitWorktreeInput): Promise<GitBranchStatusResponse> {
    return this.invoke("git.branchStatus", { workspaceId });
  }

  listCommitsToTarget({ workspaceId, targetBranch }: GitTargetBranchInput): Promise<GitCommitComparisonResponse> {
    return this.invoke("git.commitsToTarget", { workspaceId, targetBranch });
  }

  getBranchDiffSummary({ workspaceId, targetBranch }: GitTargetBranchInput): Promise<GitBranchDiffSummaryResponse> {
    return this.invoke("git.branchDiffSummary", { workspaceId, targetBranch });
  }

  readCommitDiff({ workspaceId, commitHash, relativePath }: GitCommitDiffInput): Promise<GitDiffContentResponse> {
    return this.invoke("git.commitDiff", { workspaceId, commitHash, path: relativePath });
  }

  readBranchComparisonDiff({
    workspaceId,
    targetBranch,
    relativePath,
  }: GitBranchDiffInput): Promise<GitDiffContentResponse> {
    return this.invoke("git.branchDiff", { workspaceId, targetBranch, path: relativePath });
  }

  listBranches({ workspaceId }: GitWorktreeInput): Promise<GitBranchListResponse> {
    return this.invoke("git.branches", { workspaceId });
  }

  pushBranch({ workspaceId }: GitWorktreeInput): Promise<string> {
    return this.invoke("git.push", { workspaceId });
  }

  publishBranch({ workspaceId }: GitWorktreeInput): Promise<string> {
    return this.invoke("git.publish", { workspaceId });
  }

  renameBranch({ workspaceId, nextBranch }: GitRenameBranchInput): Promise<GitStatusOperationResponse> {
    return this.invoke("git.renameBranch", { workspaceId, nextBranch });
  }

  getAuthorName({ workspaceId }: GitWorktreeInput): Promise<string> {
    return this.invoke("git.authorName", { workspaceId });
  }

  mergePullRequest({ workspaceId, prNumber, method, deleteBranch }: GitPrMergeInput): Promise<{ output: string }> {
    return this.invoke("git.prMerge", { workspaceId, prNumber, method, deleteBranch });
  }

  closePullRequest({ workspaceId, prNumber }: GitPrCloseInput): Promise<{ output: string }> {
    return this.invoke("git.prClose", { workspaceId, prNumber });
  }
}

let cachedGitRpc: DaemonGitClient | null = null;

/**
 * Lazily resolves the git Domain RPC adapter over the root transport
 * (dependency direction: Domain RPC adapter → root RPC transport).
 */
export async function getGitRpc(): Promise<DaemonGitClient> {
  if (!cachedGitRpc) {
    cachedGitRpc = new DaemonGitClient(request);
  }
  return cachedGitRpc;
}
