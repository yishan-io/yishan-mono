import type { GitChangesBySection } from "@shared/contracts/generated/daemon";

/**
 * Working-tree changes as the UI shows them. The daemon reports raw `git status` sections; this
 * module is the one place that dedupes them by path and pairs an unstaged delete with an untracked
 * add as a rename, so the Changes tab and the workspace badge always agree.
 */

export type GitChangeKind = "added" | "modified" | "deleted" | "renamed" | "untracked";

export type GitChangeFile = {
  path: string;
  kind: GitChangeKind;
  additions: number;
  deletions: number;
};

export type GitChangeSections = {
  unstaged: GitChangeFile[];
  staged: GitChangeFile[];
  untracked: GitChangeFile[];
};

export function createEmptyGitChangeSections(): GitChangeSections {
  return { unstaged: [], staged: [], untracked: [] };
}

/** Normalizes a repo-relative path to forward slashes; returns "" for an empty or directory path. */
export function normalizeGitChangePath(path: string): string {
  const normalizedPath = path.trim().replace(/\\/g, "/");
  if (!normalizedPath || normalizedPath.endsWith("/")) {
    return "";
  }
  return normalizedPath;
}

/** Narrows the daemon's free-form kind string; unknown kinds show as modified. */
export function toGitChangeKind(kind: string): GitChangeKind {
  if (kind === "added" || kind === "deleted" || kind === "modified" || kind === "renamed" || kind === "untracked") {
    return kind;
  }
  return "modified";
}

function getParentPath(path: string): string {
  const slashIndex = path.lastIndexOf("/");
  return slashIndex <= 0 ? "" : path.slice(0, slashIndex);
}

function getFileExtension(path: string): string {
  const fileName = path.split("/").pop() ?? "";
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === fileName.length - 1) {
    return "";
  }
  return fileName.slice(dotIndex + 1).toLowerCase();
}

/** Merges entries that share a path: deleted wins over added, added over modified; line counts take the max. */
export function dedupeGitChangeFiles(files: GitChangeFile[]): GitChangeFile[] {
  const byPath = new Map<string, GitChangeFile>();
  for (const file of files) {
    const path = normalizeGitChangePath(file.path);
    if (!path) {
      continue;
    }
    const existing = byPath.get(path);
    if (!existing) {
      byPath.set(path, { ...file, path });
      continue;
    }
    const kind =
      existing.kind === "deleted" || file.kind === "deleted"
        ? "deleted"
        : existing.kind === "added" || file.kind === "added"
          ? "added"
          : "modified";
    byPath.set(path, {
      ...existing,
      kind,
      additions: Math.max(existing.additions, file.additions),
      deletions: Math.max(existing.deletions, file.deletions),
    });
  }
  return [...byPath.values()];
}

/** Finds the untracked add that most likely replaced a deleted file: same folder first, then same extension. */
function findRenameTarget(
  deletedFile: GitChangeFile,
  addedUntracked: GitChangeFile[],
  consumedAddedPaths: Set<string>,
): GitChangeFile | undefined {
  const extension = getFileExtension(deletedFile.path);
  const parentPath = getParentPath(deletedFile.path);
  const available = addedUntracked.filter((candidate) => !consumedAddedPaths.has(candidate.path));
  return (
    available.find(
      (candidate) =>
        getParentPath(candidate.path) === parentPath && (!extension || getFileExtension(candidate.path) === extension),
    ) ?? available.find((candidate) => extension !== "" && getFileExtension(candidate.path) === extension)
  );
}

/** Replaces rename-like pairs (an unstaged delete plus an untracked add) with one unstaged "renamed" entry. */
export function reconcileRenameLikePairs(input: GitChangeSections): GitChangeSections {
  const deletedUnstaged = input.unstaged.filter((file) => file.kind === "deleted");
  const addedUntracked = input.untracked.filter((file) => file.kind === "added");
  if (deletedUnstaged.length === 0 || addedUntracked.length === 0) {
    return input;
  }

  const renamedByNewPath = new Map<string, GitChangeFile>();
  const consumedDeletedPaths = new Set<string>();
  const consumedAddedPaths = new Set<string>();

  for (const deletedFile of deletedUnstaged) {
    const target = findRenameTarget(deletedFile, addedUntracked, consumedAddedPaths);
    if (!target) {
      continue;
    }
    consumedDeletedPaths.add(deletedFile.path);
    consumedAddedPaths.add(target.path);
    const existing = renamedByNewPath.get(target.path);
    renamedByNewPath.set(target.path, {
      path: target.path,
      kind: "renamed",
      additions: Math.max(existing?.additions ?? 0, target.additions, deletedFile.additions),
      deletions: Math.max(existing?.deletions ?? 0, target.deletions, deletedFile.deletions),
    });
  }

  if (renamedByNewPath.size === 0) {
    return input;
  }

  return {
    ...input,
    unstaged: dedupeGitChangeFiles([
      ...input.unstaged.filter((file) => !consumedDeletedPaths.has(file.path)),
      ...renamedByNewPath.values(),
    ]),
    untracked: dedupeGitChangeFiles(input.untracked.filter((file) => !consumedAddedPaths.has(file.path))),
  };
}

/** Turns the daemon's raw sections into the deduped, rename-reconciled sections the UI shows. */
export function processGitChangeSections(raw: GitChangesBySection): GitChangeSections {
  const process = (files: GitChangesBySection["staged"]) =>
    dedupeGitChangeFiles(files.map((file) => ({ ...file, kind: toGitChangeKind(file.kind) })));
  return reconcileRenameLikePairs({
    unstaged: process(raw.unstaged),
    staged: process(raw.staged),
    untracked: process(raw.untracked),
  });
}

/** Number of files across all sections. */
export function countGitChangeFiles(sections: GitChangeSections): number {
  return sections.staged.length + sections.unstaged.length + sections.untracked.length;
}

/** Sums additions and deletions across all sections. */
export function sumGitChangeLines(sections: GitChangeSections): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const file of [...sections.staged, ...sections.unstaged, ...sections.untracked]) {
    additions += Math.max(0, file.additions);
    deletions += Math.max(0, file.deletions);
  }
  return { additions, deletions };
}

/** Number of distinct paths across the branch diff and the uncommitted sections. */
export function countUniqueChangedPaths(branchDiffFiles: string[], sections: GitChangeSections): number {
  const paths = new Set<string>();
  for (const path of [...branchDiffFiles, ...sections.staged, ...sections.unstaged, ...sections.untracked].map(
    (entry) => normalizeGitChangePath(typeof entry === "string" ? entry : entry.path),
  )) {
    if (path) {
      paths.add(path);
    }
  }
  return paths.size;
}
