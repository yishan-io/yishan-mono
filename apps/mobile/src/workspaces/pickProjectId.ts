/**
 * The project a per-project list shows: the one the user picked if it is still there, else the project of the
 * workspace shown, else the first.
 */
export function pickProjectId(
  projectIds: string[],
  pickedId: string | null,
  currentProjectId: string | null,
): string | null {
  if (pickedId && projectIds.includes(pickedId)) return pickedId;
  if (currentProjectId && projectIds.includes(currentProjectId)) return currentProjectId;
  return projectIds[0] ?? null;
}
