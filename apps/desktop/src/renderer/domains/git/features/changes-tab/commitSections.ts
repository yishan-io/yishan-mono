import type { GitCommit, GitCommitFile } from "@yishan-io/core/daemon/generated";
import { gitStatusToChangeKind, normalizeGitChangePath } from "@yishan-io/core/git";
import type { GitChangeKind, GitChangeSections } from "@yishan-io/core/git";
import type { TFunction } from "i18next";
import type { ChangesSection } from "./changesSections";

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
