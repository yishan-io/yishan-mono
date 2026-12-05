import { getString } from "./toolCall";

type Args = Readonly<Record<string, unknown>>;

type TaskCall = {
  /** What the call acted on, when it names no task id. */
  label?: (args: Args) => string;
  /** The argument a badge shows, beside what the action already says. */
  badge?: { argument: string; color: string };
  /** The arguments listed in the card. */
  args: string[];
};

const PREVIEW_LENGTH = 200;

/** Arguments that can be long, so only their start is shown. */
const LONG_ARGS = new Set(["content", "outcome", "description", "context", "goal"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A task id short enough to read: the first block of a UUID, other ids whole. */
export function shortTaskId(id: string): string {
  return UUID.test(id) ? id.slice(0, 8) : id;
}

const filters = (args: Args) => {
  const values = ["status", "priority", "tags"].flatMap((name) => formatArgument(name, args[name]) ?? []);
  return values.join(" · ");
};

const TASK_CALLS: Record<string, TaskCall> = {
  task_start: {
    label: (args) => getString(args, "title") ?? "",
    badge: { argument: "priority", color: "text.secondary" },
    args: ["goal", "context", "description", "acceptanceCriteria", "priority", "tags", "workspaceId"],
  },
  task_list: { label: filters, args: ["status", "priority", "tags", "workspaceId"] },
  task_search: {
    label: (args) => getString(args, "query") ?? "",
    args: ["status", "priority", "tags", "workspaceId"],
  },
  task_read: { args: ["id", "document"] },
  task_update: {
    badge: { argument: "status", color: "info.main" },
    args: ["id", "title", "description", "status", "priority", "tags"],
  },
  task_write: { args: ["id", "document", "content"] },
  task_append_note: { args: ["id", "content"] },
  task_finish: { args: ["id", "outcome"] },
  task_link_workspace: { args: ["id", "workspaceId"] },
  task_template_read: { label: () => "", args: [] },
};

/** Describes a task_* call from its arguments. */
export function parseTaskCall(toolName: string, args: Args) {
  const operation = toolName.replace(/^task_/, "");
  const call = TASK_CALLS[toolName];
  const taskId = call?.label ? null : getString(args, "id");
  const badgeLabel = call?.badge ? getString(args, call.badge.argument) : null;
  return {
    operation,
    /** The task the call acted on, to look up its title; null when the label says what it acted on. */
    taskId,
    label: call?.label ? call.label(args) : taskId ? shortTaskId(taskId) : toolName,
    badge: call?.badge && badgeLabel ? { label: badgeLabel, color: call.badge.color } : undefined,
    args: (call?.args ?? []).flatMap((name): [string, string][] => {
      const value = formatArgument(name, args[name]);
      return value ? [[name, value]] : [];
    }),
  };
}

function formatArgument(name: string, value: unknown): string | null {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value !== "string") return null;
  return LONG_ARGS.has(name) && value.length > PREVIEW_LENGTH ? `${value.slice(0, PREVIEW_LENGTH)}…` : value;
}
