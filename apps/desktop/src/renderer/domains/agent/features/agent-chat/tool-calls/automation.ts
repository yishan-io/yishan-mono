import type { ToolBadge } from "@renderer/ui/agent/tool-cards/types";
import type { ResultDisplay } from "@yishan-io/core/agentChat";
import { getString } from "./toolCall";

type Args = Readonly<Record<string, unknown>>;
type Details = ResultDisplay["details"];

const PROMPT_PREVIEW_LENGTH = 200;

/**
 * Where each listed argument lives: automation_* calls nest the trigger and the action; scheduled_job_* calls
 * (from sessions before the rename) keep them flat, so the flat name is tried first.
 */
const ARG_PATHS: Record<string, readonly string[]> = {
  automationId: ["automationId", "jobId"],
  cronExpression: ["cronExpression", "trigger.schedule.cronExpression"],
  trigger: ["trigger.type", "trigger.source"],
  sourceBranch: ["action.delegate.sourceBranch"],
  timezone: ["timezone", "trigger.schedule.timezone"],
  catchUp: ["trigger.schedule.catchUp"],
  model: ["model", "action.agentRun.model", "action.delegate.model"],
  timeoutSeconds: ["timeoutSeconds", "action.agentRun.timeoutSeconds"],
  prompt: ["prompt", "action.agentRun.prompt", "action.delegate.prompt"],
};

const DEFINITION_ARGS = [
  "name",
  "trigger",
  "cronExpression",
  "timezone",
  "catchUp",
  "sourceBranch",
  "model",
  "timeoutSeconds",
  "prompt",
];

/** The arguments each operation lists, in order. */
const LISTED_ARGS: Record<string, readonly string[]> = {
  list: ["projectId"],
  create: [...DEFINITION_ARGS, "projectId"],
  update: ["automationId", "status", ...DEFINITION_ARGS],
  delete: ["automationId"],
  run: ["automationId", "eventId"],
  runs: ["automationId", "limit"],
};

const RUN_STATUS_COLORS: Record<string, string> = {
  succeeded: "success.main",
  failed: "error.main",
  running: "info.main",
  pending: "info.main",
  skipped: "text.secondary",
};

/** Describes an automation_* (or older scheduled_job_*) call from its arguments and its result's details. */
export function parseAutomationCall(toolName: string, args: Args, result: ResultDisplay | null) {
  const details = result?.isError ? undefined : result?.details;
  const operation = toolName.replace(/^(automation|scheduled_job)_/, "");
  const name = getString(details, "automationName") ?? getString(details, "jobName") ?? getString(args, "name");
  const id = argument(args, "automationId");
  const subject = name ?? (typeof id === "string" ? id : "automation");
  const count = typeof details?.count === "number" ? details.count : null;
  const { label, badges } = describe(operation, args, details, subject, count);
  return {
    operation,
    label,
    badges,
    args: (LISTED_ARGS[operation] ?? []).flatMap((key): [string, string][] => {
      const value = formatArgument(key, argument(args, key));
      return value ? [[key, value]] : [];
    }),
  };
}

function describe(
  operation: string,
  args: Args,
  details: Details,
  subject: string,
  count: number | null,
): { label: string; badges: ToolBadge[] } {
  switch (operation) {
    case "list":
      return { label: count === null ? "List automations" : plural(count, "automation"), badges: [] };
    case "create":
      return { label: subject, badges: [...triggerBadge(args, details), { label: "create", color: "success.main" }] };
    case "update": {
      const status = getString(args, "status");
      const badge = status
        ? { label: status === "paused" ? "pause" : "resume", color: "warning.main" }
        : { label: "update", color: "primary.main" };
      return { label: subject, badges: [...triggerBadge(args, details), badge] };
    }
    case "delete":
      return { label: subject, badges: [{ label: "delete", color: "error.main" }] };
    case "run": {
      const replay = getString(args, "eventId") !== null;
      return { label: subject, badges: [{ label: replay ? "replay" : "run now", color: "text.secondary" }] };
    }
    case "runs": {
      const latest = getString(details, "latestStatus");
      const badges = [{ label: count === null ? "runs" : plural(count, "run"), color: "info.main" }];
      if (latest) badges.push({ label: latest, color: RUN_STATUS_COLORS[latest] ?? "text.secondary" });
      return { label: subject, badges };
    }
  }
  return { label: operation, badges: [] };
}

/** What starts the automation: its schedule or its event, as the call set it or as it is after the call. */
function triggerBadge(args: Args, details: Details): ToolBadge[] {
  const trigger =
    argument(args, "cronExpression") ??
    getString(details, "cronExpression") ??
    argument(args, "trigger") ??
    getString(details, "triggerType");
  return typeof trigger === "string" && trigger ? [{ label: trigger, color: "text.secondary" }] : [];
}

/** The value of a listed argument, at the first of its paths that holds one. */
function argument(args: Args, key: string): unknown {
  for (const path of ARG_PATHS[key] ?? [key]) {
    const value = path.split(".").reduce<unknown>((node, part) => (isRecord(node) ? node[part] : undefined), args);
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function formatArgument(name: string, value: unknown): string | null {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string" || value.length === 0) return null;
  return name === "prompt" && value.length > PROMPT_PREVIEW_LENGTH
    ? `${value.slice(0, PROMPT_PREVIEW_LENGTH)}…`
    : value;
}
