import type { WorkspaceFileEntry } from "../../externalApps";
import { normalizeRelativePath } from "./fileTreePaths";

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

export function isPathWithinOrEqual(path: string, candidateParentPath: string): boolean {
  return path === candidateParentPath || path.startsWith(`${candidateParentPath}/`);
}
