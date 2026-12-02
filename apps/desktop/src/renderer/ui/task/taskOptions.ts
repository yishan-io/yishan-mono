import type { Task } from "@shared/contracts/generated/daemon";

/** Every Local Task status, in workflow order. */
export const TASK_STATUSES: Task["status"][] = ["new", "progressing", "done", "cancelled"];

/** Every Local Task priority, lowest first. */
export const TASK_PRIORITIES: Task["priority"][] = ["low", "medium", "high"];

/** Compact variant of the status and priority selects. */
export const COMPACT_TASK_SELECT_SX = { typography: "caption", "& .MuiSelect-select": { py: 0.5, pl: 1, pr: 4 } };
