import type { GitCommit, GitCommitComparison, GitCommitFile } from "@shared/contracts/generated/daemon";
import { normalizeGitChangePath } from "../../changes/gitChangeSections";
import type { ProjectCommitComparisonSelection } from "../project-git-changes/ProjectCommitComparison";
import type { ProjectGitChangeKind, ProjectGitChangesSection } from "../project-git-changes/ProjectGitChangesList";

/** Maps a git --name-status letter to a ProjectGitChangeKind. */
function gitStatusToChangeKind(status: string): ProjectGitChangeKind {
  if (status === "A") return "added";
  if (status === "D") return "deleted";
  if (status === "R" || status === "C") return "renamed";
  return "modified";
}

export function createEmptyRepoCommitComparison(): GitCommitComparison {
  return { currentBranch: "", targetBranch: "", allChangedFiles: [], commits: [] };
}

export function buildCommitChangesSection(commit: GitCommit): ProjectGitChangesSection {
  const seen = new Set<string>();
  const files = commit.changedFiles.flatMap((f) => {
    const path = normalizeGitChangePath(f.path);
    if (!path || seen.has(path)) return [];
    seen.add(path);
    return [{ path, kind: gitStatusToChangeKind(f.status), additions: 0, deletions: 0 }];
  });
  return { id: "commit-files", label: `Changes in ${commit.shortHash}`, files };
}

export function buildAllCommitChangesSection(
  allChangedFiles: GitCommitFile[],
  uncommittedKindByPath: Map<string, ProjectGitChangeKind>,
): ProjectGitChangesSection {
  const seen = new Set<string>();
  const files = allChangedFiles.flatMap((f) => {
    const path = normalizeGitChangePath(f.path);
    if (!path || seen.has(path)) return [];
    seen.add(path);
    const kind = uncommittedKindByPath.get(path) ?? gitStatusToChangeKind(f.status);
    return [{ path, kind, additions: 0, deletions: 0 }];
  });
  return { id: "all-commit-files", label: "Changes in all", files };
}
