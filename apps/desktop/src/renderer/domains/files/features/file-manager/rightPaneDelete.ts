/**
 * Returns true when deletedPath should be treated as a directory in the current file listing.
 */
export function isDeletedPathDirectory(files: string[], deletedPath: string): boolean {
  const normalized = deletedPath.replace(/\/+$/, "");
  const prefix = `${normalized}/`;

  return files.some((filePath) => {
    const normalizedFilePath = filePath.replace(/\\/g, "/");
    return normalizedFilePath === `${normalized}/` || normalizedFilePath.startsWith(prefix);
  });
}
