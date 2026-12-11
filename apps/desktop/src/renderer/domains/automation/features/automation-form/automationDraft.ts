import type { Automation, AutomationCreateParams, AutomationUpdateParams } from "@yishan-io/core/daemon/generated";
import {
  DEFAULT_AUTOMATION_AGENT,
  DEFAULT_TIMEOUT_MINUTES,
  type ScheduleType,
  inferScheduleFromCron,
} from "../../schedule/scheduleRules";

/** What happens to a schedule's occurrences missed while the computer was off. */
export type CatchUp = "none" | "latest";

/** The fields of the automation form; the trigger is a schedule and the action runs an agent. */
export type AutomationDraft = {
  name: string;
  projectId: string;
  prompt: string;
  scheduleType: ScheduleType;
  scheduleTime: string;
  weeklyDay: string;
  /** Follows the schedule fields unless the schedule is custom. */
  cronExpression: string;
  timezone: string;
  catchUp: CatchUp;
  agentKind: string;
  /** "provider/id"; empty runs the agent's default model. */
  model: string;
  /** As typed; see parseTimeoutMinutes. */
  timeoutMinutes: string;
};

/** A new automation's draft, or the draft of an edit to `automation`. */
export function initialDraft(automation: Automation | undefined, projectId: string): AutomationDraft {
  const schedule = automation?.trigger.schedule;
  const agent = automation?.action.agentRun;
  if (!automation || !schedule || !agent) {
    return {
      name: automation?.name ?? "",
      projectId: automation?.projectId ?? projectId,
      prompt: "",
      scheduleType: "weekday",
      scheduleTime: "09:00",
      weeklyDay: "1",
      cronExpression: "0 9 * * 1-5",
      timezone: "UTC",
      catchUp: "none",
      agentKind: DEFAULT_AUTOMATION_AGENT,
      model: "",
      timeoutMinutes: String(DEFAULT_TIMEOUT_MINUTES),
    };
  }
  return {
    name: automation.name,
    projectId: automation.projectId,
    prompt: agent.prompt,
    cronExpression: schedule.cronExpression,
    timezone: schedule.timezone,
    catchUp: schedule.catchUp === "latest" ? "latest" : "none",
    agentKind: agent.agentKind,
    model: agent.model ?? "",
    timeoutMinutes: String(Math.max(1, Math.round(agent.timeoutSeconds / 60))),
    ...inferScheduleFromCron(schedule.cronExpression),
  };
}

function scheduleOf(draft: AutomationDraft) {
  return {
    cronExpression: draft.cronExpression.trim(),
    timezone: draft.timezone.trim() || "UTC",
    catchUp: draft.catchUp,
  };
}

/** The create request of a draft; automations always run on this machine (`nodeId`). */
export function toCreateParams(
  draft: AutomationDraft,
  projectId: string,
  nodeId: string,
  timeoutMinutes: number,
): AutomationCreateParams {
  return {
    projectId,
    nodeId,
    name: draft.name.trim(),
    trigger: { source: "schedule", schedule: scheduleOf(draft) },
    action: {
      kind: "agent_run",
      agentRun: {
        agentKind: draft.agentKind,
        prompt: draft.prompt.trim(),
        model: draft.model || undefined,
        timeoutSeconds: timeoutMinutes * 60,
      },
    },
  };
}

/** The update request of a draft; an empty model clears it, so the agent's default runs. */
export function toUpdateParams(
  draft: AutomationDraft,
  timeoutMinutes: number,
): Omit<AutomationUpdateParams, "automationId"> {
  return {
    name: draft.name.trim(),
    trigger: { schedule: scheduleOf(draft) },
    action: {
      agentRun: {
        agentKind: draft.agentKind,
        prompt: draft.prompt.trim(),
        model: draft.model || null,
        timeoutSeconds: timeoutMinutes * 60,
      },
    },
  };
}
