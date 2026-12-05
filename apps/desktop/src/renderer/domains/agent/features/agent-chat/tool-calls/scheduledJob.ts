import type { ToolBadge } from "@renderer/ui/agent/tool-cards/types";
import type { ResultDisplay } from "../../../chat/transcript/types";
import { getString } from "./toolCall";

type Args = Readonly<Record<string, unknown>>;
type Details = ResultDisplay["details"];

const PROMPT_PREVIEW_LENGTH = 200;

/** The arguments a call lists, in order. */
const LISTED_ARGS: Record<string, readonly string[]> = {
  scheduled_job_list: ["projectId"],
  scheduled_job_create: ["name", "cronExpression", "timezone", "model", "timeoutSeconds", "prompt", "projectId"],
  scheduled_job_update: ["jobId", "status", "name", "cronExpression", "timezone", "model", "timeoutSeconds", "prompt"],
  scheduled_job_delete: ["jobId"],
  scheduled_job_run: ["jobId"],
  scheduled_job_runs: ["jobId", "limit"],
};

const RUN_STATUS_COLORS: Record<string, string> = {
  succeeded: "success.main",
  failed: "error.main",
  running: "info.main",
  pending: "info.main",
};

/** Describes a scheduled_job_* call from its arguments and its result's details. */
export function parseScheduledJobCall(toolName: string, args: Args, result: ResultDisplay | null) {
  const details = result?.isError ? undefined : result?.details;
  const jobName = getString(details, "jobName") ?? getString(args, "name");
  const jobLabel = jobName ?? getString(args, "jobId") ?? "scheduled job";
  const count = typeof details?.count === "number" ? details.count : null;
  const { label, badges } = describe(toolName, args, details, jobLabel, count);
  return {
    operation: toolName.replace(/^scheduled_job_/, ""),
    label,
    badges,
    args: (LISTED_ARGS[toolName] ?? []).flatMap((name): [string, string][] => {
      const value = formatArgument(name, args[name]);
      return value ? [[name, value]] : [];
    }),
  };
}

function describe(
  toolName: string,
  args: Args,
  details: Details,
  jobLabel: string,
  count: number | null,
): { label: string; badges: ToolBadge[] } {
  switch (toolName) {
    case "scheduled_job_list":
      return { label: count === null ? "List scheduled jobs" : plural(count, "scheduled job"), badges: [] };
    case "scheduled_job_create":
      return { label: jobLabel, badges: [...scheduleBadge(args, details), { label: "create", color: "success.main" }] };
    case "scheduled_job_update": {
      const status = getString(args, "status");
      const badge = status
        ? { label: status === "paused" ? "pause" : "resume", color: "warning.main" }
        : { label: "update", color: "primary.main" };
      return { label: jobLabel, badges: [...scheduleBadge(args, details), badge] };
    }
    case "scheduled_job_delete":
      return { label: jobLabel, badges: [{ label: "delete", color: "error.main" }] };
    case "scheduled_job_run":
      return { label: jobLabel, badges: [{ label: "run now", color: "secondary.main" }] };
    case "scheduled_job_runs": {
      const latest = getString(details, "latestStatus");
      const badges = [{ label: count === null ? "runs" : plural(count, "run"), color: "info.main" }];
      if (latest) badges.push({ label: latest, color: RUN_STATUS_COLORS[latest] ?? "text.secondary" });
      return { label: jobLabel, badges };
    }
  }
  return { label: toolName, badges: [] };
}

/** The job's schedule: what the call set, or what the job has after it. */
function scheduleBadge(args: Args, details: Details): ToolBadge[] {
  const cron = getString(args, "cronExpression") ?? getString(details, "cronExpression");
  return cron ? [{ label: cron, color: "text.secondary" }] : [];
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
