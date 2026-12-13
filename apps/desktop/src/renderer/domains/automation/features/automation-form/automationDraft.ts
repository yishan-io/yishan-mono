import type { Automation } from "@yishan-io/core/daemon/generated";
import {
  DEFAULT_AUTOMATION_AGENT,
  DEFAULT_TIMEOUT_MINUTES,
  type ScheduleType,
  inferScheduleFromCron,
} from "../../schedule/scheduleRules";
import { DEFAULT_SOURCE_BRANCH, type TriggerChoice, actionKindsFor } from "../../triggers/triggerRules";

/** What happens to a schedule's occurrences missed while the computer was off. */
export type CatchUp = "none" | "latest";

/**
 * The fields of the automation form. Every trigger and action keeps its own fields, so switching the choice back and
 * forth loses nothing; only the fields of the chosen trigger and action are sent.
 */
export type AutomationDraft = {
  name: string;
  projectId: string;
  /** The trigger's event source and type; one this app does not know is kept as it is and not edited. */
  triggerSource: string;
  triggerType: string;
  scheduleType: ScheduleType;
  scheduleTime: string;
  weeklyDay: string;
  /** Follows the schedule fields unless the schedule is custom. */
  cronExpression: string;
  timezone: string;
  catchUp: CatchUp;
  /** Webhook trigger: the webhooks whose requests start the automation; a revoked one stays until it is replaced. */
  hookIds: string[];
  /** Webhook trigger: the event types it is limited to; none means every request. */
  eventTypes: string[];
  /** GitHub trigger: what it is limited to; none means no limit. Only the filters its event can have are sent. */
  labels: string[];
  branches: string[];
  senders: string[];
  /** The action's kind; one this app does not know is kept as it is and not edited. */
  actionKind: string;
  /** Run-agent and delegate actions: what the agent is asked. */
  prompt: string;
  agentKind: string;
  /** "provider/id"; empty runs the agent's default model. */
  model: string;
  /** Run-agent action, as typed; see parseTimeoutMinutes. */
  timeoutMinutes: string;
  /** Delegate action: the branch the new workspace starts from. */
  sourceBranch: string;
};

function defaultDraft(projectId: string): AutomationDraft {
  return {
    name: "",
    projectId,
    triggerSource: "schedule",
    triggerType: "schedule.due",
    scheduleType: "weekday",
    scheduleTime: "09:00",
    weeklyDay: "1",
    cronExpression: "0 9 * * 1-5",
    timezone: "UTC",
    catchUp: "none",
    hookIds: [],
    eventTypes: [],
    labels: [],
    branches: [],
    senders: [],
    actionKind: "agent_run",
    prompt: "",
    agentKind: DEFAULT_AUTOMATION_AGENT,
    model: "",
    timeoutMinutes: String(DEFAULT_TIMEOUT_MINUTES),
    sourceBranch: DEFAULT_SOURCE_BRANCH,
  };
}

function triggerFields({ trigger }: Automation): Partial<AutomationDraft> {
  const fields: Partial<AutomationDraft> = { triggerSource: trigger.source, triggerType: trigger.type };
  const { schedule, filters } = trigger;
  for (const name of ["hookIds", "eventTypes", "labels", "branches", "senders"] as const) {
    const values = filters?.[name];
    if (values) fields[name] = values;
  }

  if (schedule) {
    Object.assign(fields, {
      cronExpression: schedule.cronExpression,
      timezone: schedule.timezone,
      catchUp: schedule.catchUp === "latest" ? "latest" : "none",
      ...inferScheduleFromCron(schedule.cronExpression),
    });
  }
  return fields;
}

function actionFields({ action }: Automation): Partial<AutomationDraft> {
  const { agentRun, delegate } = action;
  const fields: Partial<AutomationDraft> = { actionKind: action.kind };
  if (agentRun) {
    Object.assign(fields, {
      prompt: agentRun.prompt,
      agentKind: agentRun.agentKind,
      model: agentRun.model ?? "",
      timeoutMinutes: String(Math.max(1, Math.round(agentRun.timeoutSeconds / 60))),
    });
  }

  if (delegate) {
    Object.assign(fields, {
      prompt: delegate.prompt,
      agentKind: delegate.agentKind ?? DEFAULT_AUTOMATION_AGENT,
      model: delegate.model ?? "",
      sourceBranch: delegate.sourceBranch ?? DEFAULT_SOURCE_BRANCH,
    });
  }

  return fields;
}

/** The changes that pick another trigger: an action the trigger cannot start gives way to the first one it can. */
export function triggerChange(draft: AutomationDraft, choice: TriggerChoice): Partial<AutomationDraft> {
  const kinds: readonly string[] = actionKindsFor(choice.source);
  const change = { triggerSource: choice.source, triggerType: choice.type };
  return kinds.includes(draft.actionKind) ? change : { ...change, actionKind: kinds[0] };
}

/** A new automation's draft, or the draft of an edit to `automation`. */
export function initialDraft(automation: Automation | undefined, projectId: string): AutomationDraft {
  const base = defaultDraft(automation?.projectId ?? projectId);
  if (!automation) return base;
  return { ...base, name: automation.name, ...triggerFields(automation), ...actionFields(automation) };
}
