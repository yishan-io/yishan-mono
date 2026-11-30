/** Parses the project ID from a tree row ID like "project:projectId". */
export function parseProjectRowProjectId(rowId: string): string {
  return rowId.replace(/^project:/, "");
}
