import type { Task } from "@yishan-io/core/daemon/generated";

type Status = Task["status"];

/** One row of the grouped task list: a status heading, a task under it, or the foot of a long group. */
export type TaskListItem =
  | { kind: "group"; status: Status; count: number; open: boolean }
  | { kind: "task"; task: Task }
  /** How many more the group holds, and whether it shows more than its first page. */
  | { kind: "more"; status: Status; remaining: number; canFold: boolean };

/** How many finished tasks an opened Done group shows at first, and how many each "more" adds. */
export const DONE_PAGE_SIZE = 20;

/** Work in hand first, then what waits; finished work last. */
const GROUP_ORDER: Status[] = ["progressing", "new", "done", "cancelled"];

/** Finished groups start folded: they are history, seldom what one opens the list for. */
const FOLDED_BY_DEFAULT = new Set<Status>(["done", "cancelled"]);

/** Whether a group shows its tasks: its default, flipped when the user toggled it. */
export function isGroupOpen(status: Status, toggled: ReadonlySet<Status>): boolean {
  return FOLDED_BY_DEFAULT.has(status) ? toggled.has(status) : !toggled.has(status);
}

/**
 * The tasks under status headings, in group order, keeping each group's own order (the newest change first); empty
 * groups are left out. Done can hold hundreds, so it shows only its first `doneShown` tasks and a "more" row.
 */
export function groupTaskRows(tasks: Task[], toggled: ReadonlySet<Status>, doneShown = DONE_PAGE_SIZE): TaskListItem[] {
  const items: TaskListItem[] = [];
  for (const status of GROUP_ORDER) {
    const group = tasks.filter((task) => task.status === status);
    if (group.length === 0) continue;
    const open = isGroupOpen(status, toggled);
    items.push({ kind: "group", status, count: group.length, open });
    if (!open) continue;
    const shown = status === "done" ? group.slice(0, doneShown) : group;
    for (const task of shown) items.push({ kind: "task", task });
    const remaining = group.length - shown.length;
    if (status === "done" && (remaining > 0 || doneShown > DONE_PAGE_SIZE)) {
      items.push({ kind: "more", status, remaining, canFold: doneShown > DONE_PAGE_SIZE });
    }
  }
  return items;
}
