import type { Task } from "@yishan-io/core/daemon/generated";

type Status = Task["status"];

/** One row of the grouped task list: a status heading or a task under it. */
export type TaskListItem =
  { kind: "group"; status: Status; count: number; open: boolean } | { kind: "task"; task: Task };

/** Work in hand first, then what waits; finished work last. */
const GROUP_ORDER: Status[] = ["progressing", "new", "done", "cancelled"];

/** Finished groups start folded: they are history, seldom what one opens the list for. */
const FOLDED_BY_DEFAULT = new Set<Status>(["done", "cancelled"]);

/** Whether a group shows its tasks: its default, flipped when the user toggled it. */
export function isGroupOpen(status: Status, toggled: ReadonlySet<Status>): boolean {
  return FOLDED_BY_DEFAULT.has(status) ? toggled.has(status) : !toggled.has(status);
}

/** The tasks under status headings, in group order, keeping each group's own order; empty groups are left out. */
export function groupTaskRows(tasks: Task[], toggled: ReadonlySet<Status>): TaskListItem[] {
  const items: TaskListItem[] = [];
  for (const status of GROUP_ORDER) {
    const group = tasks.filter((task) => task.status === status);
    if (group.length === 0) continue;
    const open = isGroupOpen(status, toggled);
    items.push({ kind: "group", status, count: group.length, open });
    if (open) for (const task of group) items.push({ kind: "task", task });
  }
  return items;
}
