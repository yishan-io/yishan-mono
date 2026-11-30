import { type DaemonCall, call } from "@renderer/rpc";
import type {
  GitBranchDiffParams,
  GitBranchDiffSummary,
  GitBranchList,
  GitBranchStatus,
  GitChangesBySection,
  GitCommitComparison,
  GitCommitDiffParams,
  GitCommitParams,
  GitDiffContent,
  GitInspectParams,
  GitInspectPathParams,
  GitInspectResult,
  GitOutputResult,
  GitPathsParams,
  GitPrCloseParams,
  GitPrMergeParams,
  GitRenameBranchParams,
  GitRenameBranchResult,
  GitRevertResult,
  GitStatusParams,
  GitTargetBranchParams,
  GitTrackResult,
  GitUnstageResult,
} from "@shared/contracts/generated/daemon";

/**
 * Git namespace methods for the daemon RPC client. Params and results are the generated types of
 * the Go method table, so the compiler checks both sides of every call.
 */
export class DaemonGitClient {
  constructor(private readonly invoke: DaemonCall) {}

  listChanges(params: GitStatusParams): Promise<GitChangesBySection> {
    return this.invoke("git.listChanges", params);
  }

  inspect(params: GitInspectParams): Promise<GitInspectResult> {
    return this.invoke("git.inspect", params);
  }

  inspectPath(params: GitInspectPathParams): Promise<GitInspectResult> {
    return this.invoke("git.inspectPath", params);
  }

  trackChanges(params: GitPathsParams): Promise<GitTrackResult> {
    return this.invoke("git.track", params);
  }

  unstageChanges(params: GitPathsParams): Promise<GitUnstageResult> {
    return this.invoke("git.unstage", params);
  }

  revertChanges(params: GitPathsParams): Promise<GitRevertResult> {
    return this.invoke("git.revert", params);
  }

  commitChanges(params: GitCommitParams): Promise<string> {
    return this.invoke("git.commit", params);
  }

  getBranchStatus(params: GitStatusParams): Promise<GitBranchStatus> {
    return this.invoke("git.branchStatus", params);
  }

  listCommitsToTarget(params: GitTargetBranchParams): Promise<GitCommitComparison> {
    return this.invoke("git.commitsToTarget", params);
  }

  getBranchDiffSummary(params: GitTargetBranchParams): Promise<GitBranchDiffSummary> {
    return this.invoke("git.branchDiffSummary", params);
  }

  readCommitDiff(params: GitCommitDiffParams): Promise<GitDiffContent> {
    return this.invoke("git.commitDiff", params);
  }

  readBranchComparisonDiff(params: GitBranchDiffParams): Promise<GitDiffContent> {
    return this.invoke("git.branchDiff", params);
  }

  listBranches(params: GitStatusParams): Promise<GitBranchList> {
    return this.invoke("git.branches", params);
  }

  pushBranch(params: GitStatusParams): Promise<string> {
    return this.invoke("git.push", params);
  }

  publishBranch(params: GitStatusParams): Promise<string> {
    return this.invoke("git.publish", params);
  }

  renameBranch(params: GitRenameBranchParams): Promise<GitRenameBranchResult> {
    return this.invoke("git.renameBranch", params);
  }

  getAuthorName(params: GitStatusParams): Promise<string> {
    return this.invoke("git.authorName", params);
  }

  mergePullRequest(params: GitPrMergeParams): Promise<GitOutputResult> {
    return this.invoke("git.prMerge", params);
  }

  closePullRequest(params: GitPrCloseParams): Promise<GitOutputResult> {
    return this.invoke("git.prClose", params);
  }
}

let cachedGitRpc: DaemonGitClient | null = null;

/**
 * Lazily resolves the git Domain RPC adapter over the root transport
 * (dependency direction: Domain RPC adapter → root RPC transport).
 */
export function gitRpc(): DaemonGitClient {
  if (!cachedGitRpc) {
    cachedGitRpc = new DaemonGitClient(call);
  }
  return cachedGitRpc;
}
