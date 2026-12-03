import type { WorkspaceFileEntry } from "@shared/contracts/rpcRequestTypes";
import { getParentRelativePath, normalizeRelativePath } from "../fileTreePaths";

/**
 * File-tree refresh + eviction rules. Pure directory-refresh and entry-eviction
 * logic independent of the hook's React state.
 */

export function getImmediateChildPath(parentPath: string, descendantPath: string): string | null {
  const normalizedParentPath = normalizeRelativePath(parentPath);
  const normalizedDescendantPath = normalizeRelativePath(descendantPath);
  if (!normalizedDescendantPath) {
    return null;
  }

  if (!normalizedParentPath) {
    const firstSegment = normalizedDescendantPath.split("/").filter(Boolean)[0];
    return firstSegment ?? null;
  }

  if (!normalizedDescendantPath.startsWith(`${normalizedParentPath}/`)) {
    return null;
  }

  const remainder = normalizedDescendantPath.slice(normalizedParentPath.length + 1);
  const firstSegment = remainder.split("/").filter(Boolean)[0];
  return firstSegment ? `${normalizedParentPath}/${firstSegment}` : null;
}

export function resolveRefreshDirectoryPaths(
  changedRelativePaths: string[],
  loadedDirectoryPaths: Set<string>,
): string[] {
  if (changedRelativePaths.length === 0) {
    return ["", ...loadedDirectoryPaths].sort((left, right) => left.localeCompare(right));
  }

  const refreshPaths = new Set<string>();
  for (const changedPath of changedRelativePaths) {
    const normalizedChangedPath = normalizeRelativePath(changedPath);
    if (!normalizedChangedPath) {
      refreshPaths.add("");
      continue;
    }

    let candidate = normalizedChangedPath;
    for (;;) {
      if (loadedDirectoryPaths.has(candidate)) {
        refreshPaths.add(candidate);
        break;
      }

      const parentPath = getParentRelativePath(candidate);
      if (!parentPath) {
        refreshPaths.add("");
        break;
      }

      candidate = parentPath;
    }
  }

  return [...refreshPaths].sort((left, right) => left.localeCompare(right));
}

export function applyDirectoryRefreshes(
  currentEntries: WorkspaceFileEntry[],
  refreshResults: Array<{ directoryPath: string; files: WorkspaceFileEntry[] }>,
  loadedDirectoryPaths: Set<string>,
  _changedRelativePaths?: string[],
): WorkspaceFileEntry[] {
  let nextEntries = currentEntries;

  for (const { directoryPath, files } of refreshResults) {
    const incomingImmediateChildPaths = new Set(
      files.map((entry) => normalizeRelativePath(entry.path)).filter((path) => path.length > 0),
    );

    for (const loadedDirectoryPath of [...loadedDirectoryPaths]) {
      const immediateChildPath = getImmediateChildPath(directoryPath, loadedDirectoryPath);
      if (!immediateChildPath || incomingImmediateChildPaths.has(immediateChildPath)) {
        continue;
      }

      loadedDirectoryPaths.delete(loadedDirectoryPath);
    }

    // Root fetch is always recursive and its result is authoritative for the
    // entire workspace tree — replace unconditionally regardless of whether
    // specific changed paths are known. This ensures deleted files are removed
    // from the tree even when the incremental-eviction filter cannot see them
    // (it only inspects direct children of the refreshed directory).
    if (directoryPath === "") {
      nextEntries = mergeWorkspaceEntries([], files);
      continue;
    }

    nextEntries = nextEntries.filter((entry) => {
      const normalizedEntryPath = normalizeRelativePath(entry.path);
      if (!normalizedEntryPath) {
        return false;
      }

      // A shallow listing is authoritative for its immediate children. Also
      // remove descendants of a missing child even if it was never expanded.
      // Changed paths choose which directories to fetch, not which old entries
      // may survive a completed listing (including a dirty interim listing).
      const immediateChildPath = getImmediateChildPath(directoryPath, normalizedEntryPath);
      return immediateChildPath === null || incomingImmediateChildPaths.has(immediateChildPath);
    });
    nextEntries = mergeWorkspaceEntries(nextEntries, files);
  }

  return nextEntries;
}

/** Adds entries, replacing those with the same path; an entry once ignored stays so. */
export function mergeWorkspaceEntries(
  current: WorkspaceFileEntry[],
  incoming: WorkspaceFileEntry[],
): WorkspaceFileEntry[] {
  const mergedByPath = new Map<string, WorkspaceFileEntry>();

  for (const entry of current) {
    mergedByPath.set(entry.path, entry);
  }

  for (const entry of incoming) {
    const existingEntry = mergedByPath.get(entry.path);
    if (!existingEntry) {
      mergedByPath.set(entry.path, entry);
      continue;
    }

    mergedByPath.set(entry.path, {
      ...entry,
      isIgnored: existingEntry.isIgnored || entry.isIgnored,
    });
  }

  return [...mergedByPath.values()].sort((left, right) => left.path.localeCompare(right.path));
}
