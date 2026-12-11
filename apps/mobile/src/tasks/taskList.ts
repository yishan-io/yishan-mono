/** The task list's two views: work still to do, and work that ended. */
export const TASK_FILTERS = ["open", "done"] as const;
export type TaskFilter = (typeof TASK_FILTERS)[number];

const STATUSES_BY_FILTER: Record<TaskFilter, string[]> = {
  open: ["new", "progressing"],
  done: ["done", "cancelled"],
};

/** The task statuses a filter shows. */
export function taskStatuses(filter: TaskFilter): string[] {
  return STATUSES_BY_FILTER[filter];
}

/** A task's documents besides its brief, in reading order. */
export const TASK_DOCUMENTS = ["plan", "notes", "outcome"] as const;
export type TaskDocument = (typeof TASK_DOCUMENTS)[number];

/**
 * The project whose tasks to show: the one the user picked if it is still there, else the project of the
 * workspace shown, else the first.
 */
export function pickTaskProjectId(
  projectIds: string[],
  pickedId: string | null,
  currentProjectId: string | null,
): string | null {
  if (pickedId && projectIds.includes(pickedId)) return pickedId;
  if (currentProjectId && projectIds.includes(currentProjectId)) return currentProjectId;
  return projectIds[0] ?? null;
}
