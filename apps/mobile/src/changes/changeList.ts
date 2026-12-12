import type { GitCommitFile } from "@yishan-io/core/daemon/generated";
import {
  type DiffSource,
  type GitChangeKind,
  type GitChangeSections,
  dedupeGitChangeFiles,
  gitStatusToChangeKind,
  mergeUncommittedFiles,
} from "@yishan-io/core/git";

/** Which changes the sheet lists: everything since the target branch, the branch's commits, or the working tree. */
export type ChangeFilter = "all" | "committed" | "uncommitted";

/** What the changes sheet shows: the files of a filter, or the branch's commits. */
export type ChangesView = ChangeFilter | "commits";

/** One changed file; line counts are known only for working-tree changes. */
export type ChangeEntry = { path: string; kind: GitChangeKind; additions: number | null; deletions: number | null };

/** The files a filter lists and where their diffs come from. */
export type ChangeList = { files: ChangeEntry[]; source: DiffSource };

/** The working tree's changed files, each path once. */
export function uncommittedFiles(sections: GitChangeSections): ChangeEntry[] {
  return dedupeGitChangeFiles([...sections.staged, ...sections.unstaged, ...sections.untracked]);
}

/** The files a commit or a branch changed; git gives no line counts with them. */
export function committedFiles(files: GitCommitFile[]): ChangeEntry[] {
  return files.map(({ path, status }) => ({
    path,
    kind: gitStatusToChangeKind(status),
    additions: null,
    deletions: null,
  }));
}

/** The files a filter lists, as the desktop's Changes tab lists them. */
export function buildChangeList(
  filter: ChangeFilter,
  sections: GitChangeSections,
  committed: GitCommitFile[],
  targetBranch: string,
): ChangeList {
  const working = uncommittedFiles(sections);
  if (filter === "uncommitted" || !targetBranch) {
    return { files: working, source: { kind: "workspace" } };
  }
  const source: DiffSource = { kind: "branch", targetBranch };
  if (filter === "committed") {
    return { files: committedFiles(committed), source };
  }
  const workingByPath = new Map(working.map((file) => [file.path, file]));
  const committedPaths = new Set(committed.map((file) => file.path));
  return {
    files: mergeUncommittedFiles(committed, sections).map(({ path, status }) => {
      const change = workingByPath.get(path);
      // A file only changed in the working tree keeps that change's counts.
      const counted = change && !committedPaths.has(path);
      return {
        path,
        kind: change?.kind ?? gitStatusToChangeKind(status),
        additions: counted ? change.additions : null,
        deletions: counted ? change.deletions : null,
      };
    }),
    source,
  };
}

/** A path split into the file's name and its folder. */
export function splitPath(path: string): { name: string; folder: string } {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? { name: path, folder: "" } : { name: path.slice(slash + 1), folder: path.slice(0, slash) };
}
