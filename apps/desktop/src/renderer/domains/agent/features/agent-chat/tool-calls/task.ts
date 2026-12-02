import type { ToolBadge } from "@renderer/ui/agent/tool-cards/types";

type TaskToolName = "task_start" | "task_list" | "task_read" | "task_write" | "task_append_note" | "task_finish";

interface TaskSummary {
  label: string;
  badge?: ToolBadge;
}

function buildTaskSummary(toolName: string, args: Record<string, unknown>): TaskSummary {
  switch (toolName as TaskToolName) {
    case "task_start": {
      const title = typeof args.title === "string" ? args.title : "new task";
      return { label: title, badge: { label: "start", color: "success.main" } };
    }
    case "task_list": {
      const status = typeof args.status === "string" ? args.status : null;
      return { label: "List tasks", badge: status ? { label: status, color: "info.main" } : undefined };
    }
    case "task_read": {
      const id = typeof args.id === "string" ? args.id : "?";
      const document = typeof args.document === "string" ? args.document : null;
      return { label: id, badge: document ? { label: document, color: "secondary.main" } : undefined };
    }
    case "task_write": {
      const id = typeof args.id === "string" ? args.id : "?";
      const document = typeof args.document === "string" ? args.document : null;
      return { label: id, badge: document ? { label: document, color: "primary.main" } : undefined };
    }
    case "task_append_note": {
      const id = typeof args.id === "string" ? args.id : "?";
      return { label: id, badge: { label: "note", color: "warning.main" } };
    }
    case "task_finish": {
      const id = typeof args.id === "string" ? args.id : "?";
      return { label: id, badge: { label: "finish", color: "warning.main" } };
    }
    default:
      return { label: toolName };
  }
}

function buildArgumentsEntries(toolName: string, args: Record<string, unknown>): [string, string][] {
  switch (toolName as TaskToolName) {
    case "task_start": {
      const entries: [string, string][] = [];
      if (typeof args.title === "string") entries.push(["title", args.title]);
      if (typeof args.id === "string") entries.push(["id", args.id]);
      if (typeof args.ticket === "string") entries.push(["ticket", args.ticket]);
      if (typeof args.goal === "string") entries.push(["goal", args.goal]);
      if (typeof args.created === "string") entries.push(["created", args.created]);
      if (Array.isArray(args.acceptanceCriteria) && args.acceptanceCriteria.length > 0) {
        entries.push(["acceptanceCriteria", args.acceptanceCriteria.join(", ")]);
      }
      return entries;
    }
    case "task_list": {
      const entries: [string, string][] = [];
      if (typeof args.status === "string") entries.push(["status", args.status]);
      return entries;
    }
    case "task_read": {
      const entries: [string, string][] = [];
      if (typeof args.id === "string") entries.push(["id", args.id]);
      if (typeof args.document === "string") entries.push(["document", args.document]);
      return entries;
    }
    case "task_write": {
      const entries: [string, string][] = [];
      if (typeof args.id === "string") entries.push(["id", args.id]);
      if (typeof args.document === "string") entries.push(["document", args.document]);
      // content is typically long — show truncated preview
      if (typeof args.content === "string") {
        entries.push(["content", args.content.length > 200 ? `${args.content.slice(0, 200)}…` : args.content]);
      }
      return entries;
    }
    case "task_append_note": {
      const entries: [string, string][] = [];
      if (typeof args.id === "string") entries.push(["id", args.id]);
      if (typeof args.date === "string") entries.push(["date", args.date]);
      if (typeof args.content === "string") {
        entries.push(["content", args.content.length > 200 ? `${args.content.slice(0, 200)}…` : args.content]);
      }
      return entries;
    }
    case "task_finish": {
      const entries: [string, string][] = [];
      if (typeof args.id === "string") entries.push(["id", args.id]);
      if (typeof args.completed === "string") entries.push(["completed", args.completed]);
      if (typeof args.outcome === "string") {
        entries.push(["outcome", args.outcome.length > 200 ? `${args.outcome.slice(0, 200)}…` : args.outcome]);
      }
      return entries;
    }
    default:
      return [];
  }
}

function trimToolName(name: string): string {
  return name.startsWith("task_") ? name.slice(5) : name;
}

/** Describes a task_* call from its arguments. */
export function parseTaskCall(toolName: string, args: Readonly<Record<string, unknown>>) {
  return {
    operation: trimToolName(toolName),
    ...buildTaskSummary(toolName, args),
    args: buildArgumentsEntries(toolName, args),
  };
}
