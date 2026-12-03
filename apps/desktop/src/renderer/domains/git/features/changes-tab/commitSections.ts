import type { GitCommit, GitCommitFile } from "@shared/contracts/generated/daemon";
import type { TFunction } from "i18next";
import { normalizeGitChangePath } from "../../queries/changeSections";
import type { GitChangeKind, GitChangeSections } from "../../queries/changeSections";
import type { ChangesSection } from "./changesSections";

/** Maps a git --name-status letter to a GitChangeKind. */
function gitStatusToChangeKind(status: string): GitChangeKind {
  if (status === "A") return "added";
  if (status === "D") return "deleted";
  if (status === "R" || status === "C") return "renamed";
  return "modified";
}

export function buildCommitChangesSection(commit: GitCommit, t: TFunction): ChangesSection {
  const seen = new Set<string>();
  const files = commit.changedFiles.flatMap((f) => {
    const path = normalizeGitChangePath(f.path);
    if (!path || seen.has(path)) return [];
    seen.add(path);
    return [{ path, kind: gitStatusToChangeKind(f.status), additions: 0, deletions: 0 }];
  });
  return { id: "commit-files", label: t("files.git.changesIn", { hash: commit.shortHash }), files };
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

/** Merged files as one section; a file changed in the working tree shows that change. */
export function buildAllChangesSection(
  files: GitCommitFile[],
  sections: GitChangeSections,
  t: TFunction,
): ChangesSection {
  const uncommittedKinds = new Map<string, GitChangeKind>([
    ...[...sections.staged, ...sections.unstaged].map(({ path, kind }) => [path, kind] as const),
    ...sections.untracked.map(({ path }) => [path, "untracked"] as const),
  ]);
  return {
    id: "all-commit-files",
    label: t("files.git.changesInAll"),
    files: files.map(({ path, status }) => ({
      path,
      kind: uncommittedKinds.get(path) ?? gitStatusToChangeKind(status),
      additions: 0,
      deletions: 0,
    })),
  };
}
