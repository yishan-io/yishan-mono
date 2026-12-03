import type { WorkspaceFileEntry } from "../../externalApps";

export const LARGE_FILE_OPEN_THRESHOLD_BYTES = 2 * 1024 * 1024;

export function resolveWorkspaceAbsolutePath(worktreePath: string, relativePath: string): string {
  const trimmedRoot = worktreePath.replace(/\/+$/, "");
  const trimmedRelative = relativePath.replace(/^\/+/, "");
  return `${trimmedRoot}/${trimmedRelative}`;
}

export function mapWorkspaceEntryPaths(entries: WorkspaceFileEntry[]): string[] {
  return entries.map((entry) => entry.path).sort((left, right) => left.localeCompare(right));
}

export function mapIgnoredWorkspaceEntryPaths(entries: WorkspaceFileEntry[]): string[] {
  return entries
    .filter((entry) => entry.isIgnored)
    .map((entry) => entry.path)
    .sort((left, right) => left.localeCompare(right));
}

export function getUtf8ByteLength(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }

  return value.length;
}
