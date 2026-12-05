import { getString } from "./toolCall";

type Args = Readonly<Record<string, unknown>>;

type TaskCall = {
  /** Where the label comes from, and what it is when the call does not say. */
  label: (args: Args) => string;
  /** A fixed badge, or the argument it shows. */
  badge: { text?: string; argument?: string; color: string };
  /** The arguments listed in the card. */
  args: string[];
};

const PREVIEW_LENGTH = 200;

/** Arguments that can be long, so only their start is shown. */
const LONG_ARGS = new Set(["content", "outcome", "description", "context", "goal"]);

const getId = (args: Args) => getString(args, "id") ?? "?";

const TASK_CALLS: Record<string, TaskCall> = {
  task_start: {
    label: (args) => getString(args, "title") ?? "new task",
    badge: { text: "start", color: "success.main" },
    args: ["goal", "context", "description", "acceptanceCriteria", "priority", "tags", "workspaceId"],
  },
  task_list: {
    label: () => "List tasks",
    badge: { argument: "status", color: "info.main" },
    args: ["status", "priority", "tags", "workspaceId"],
  },
  task_search: {
    label: (args) => getString(args, "query") ?? "Search tasks",
    badge: { text: "search", color: "info.main" },
    args: ["status", "priority", "tags", "workspaceId"],
  },
  task_read: { label: getId, badge: { argument: "document", color: "secondary.main" }, args: ["id", "document"] },
  task_update: {
    label: getId,
    badge: { argument: "status", color: "info.main" },
    args: ["title", "description", "status", "priority", "tags"],
  },
  task_write: {
    label: getId,
    badge: { argument: "document", color: "primary.main" },
    args: ["id", "document", "content"],
  },
  task_append_note: { label: getId, badge: { text: "note", color: "warning.main" }, args: ["id", "content"] },
  task_finish: { label: getId, badge: { text: "finish", color: "warning.main" }, args: ["id", "outcome"] },
  task_link_workspace: { label: getId, badge: { text: "link", color: "secondary.main" }, args: ["workspaceId"] },
  task_template_read: { label: () => "Task template", badge: { text: "template", color: "secondary.main" }, args: [] },
};

/** Describes a task_* call from its arguments. */
export function parseTaskCall(toolName: string, args: Args) {
  const operation = toolName.replace(/^task_/, "");
  const call = TASK_CALLS[toolName];
  if (!call) {
    return { operation, label: toolName, args: [] };
  }

  const { text, argument, color } = call.badge;
  const badgeLabel = text ?? (argument ? getString(args, argument) : null);
  return {
    operation,
    label: call.label(args),
    badge: badgeLabel ? { label: badgeLabel, color } : undefined,
    args: call.args.flatMap((name): [string, string][] => {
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
