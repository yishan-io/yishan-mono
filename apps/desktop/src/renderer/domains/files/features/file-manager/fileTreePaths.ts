/** Normalizes one workspace-relative path for client-side comparisons. */
export function normalizeRelativePath(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

/** Returns the final path segment from one workspace-relative path. */
export function getPathName(path: string): string {
  const normalizedPath = normalizeRelativePath(path);
  const segments = normalizedPath.split("/").filter(Boolean);
  return segments.at(-1) ?? "";
}

/** Returns the parent directory path from one workspace-relative path. */
export function getParentRelativePath(path: string): string {
  const normalizedPath = normalizeRelativePath(path);
  const segments = normalizedPath.split("/").filter(Boolean);
  return segments.slice(0, -1).join("/");
}

/** Joins one directory path and child entry name into one workspace-relative path. */
export function joinRelativePath(basePath: string, childName: string): string {
  const normalizedBasePath = normalizeRelativePath(basePath);
  return normalizedBasePath ? `${normalizedBasePath}/${childName}` : childName;
}

export function resolveWorkspaceAbsolutePath(worktreePath: string, relativePath: string): string {
  const trimmedRoot = worktreePath.replace(/\/+$/, "");
  const trimmedRelative = relativePath.replace(/^\/+/, "");
  return `${trimmedRoot}/${trimmedRelative}`;
}
