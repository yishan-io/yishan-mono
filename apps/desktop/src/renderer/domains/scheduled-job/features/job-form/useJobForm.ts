import type { Job } from "@shared/contracts/generated/daemon";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { computeNextRunEstimate, describeCronExpression } from "../../schedule/scheduledJobScheduleDisplay";
import {
  DEFAULT_SCHEDULED_JOB_AGENT,
  DEFAULT_TIMEOUT_MINUTES,
  type ScheduleType,
  inferScheduleFromCron,
  parseTimeoutMinutes,
  toCronExpression,
} from "../../schedule/scheduledJobScheduleRules";

type JobDraft = {
  name: string;
  projectId: string;
  prompt: string;
  scheduleType: ScheduleType;
  scheduleTime: string;
  weeklyDay: string;
  /** Follows the schedule fields unless the schedule is custom. */
  cronExpression: string;
  timezone: string;
  agentKind: string;
  /** "provider/id"; empty runs the agent's default model. */
  model: string;
  /** As typed; see parseTimeoutMinutes. */
  timeoutMinutes: string;
};

/** State of the scheduled-job form, shared with its field groups. */
export type JobForm = ReturnType<typeof useJobForm>;

function getInitialDraft(job: Job | undefined, projectId: string): JobDraft {
  if (!job) {
    return {
      name: "",
      projectId,
      prompt: "",
      scheduleType: "weekday",
      scheduleTime: "09:00",
      weeklyDay: "1",
      cronExpression: "0 9 * * 1-5",
      timezone: "UTC",
      agentKind: DEFAULT_SCHEDULED_JOB_AGENT,
      model: "",
      timeoutMinutes: String(DEFAULT_TIMEOUT_MINUTES),
    };
  }
  const { name, prompt, cronExpression, timezone, agentKind } = job;
  return {
    name,
    prompt,
    cronExpression,
    timezone,
    agentKind,
    model: job.model ?? "",
    timeoutMinutes: String(Math.max(1, Math.round(job.timeoutSeconds / 60))),
    projectId: job.projectId,
    ...inferScheduleFromCron(cronExpression),
  };
}

/** Draft of a new scheduled job, or of an edit to `job`, with its schedule preview. */
export function useJobForm(job: Job | undefined, defaultProjectId: string) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => getInitialDraft(job, defaultProjectId));

  const update = (patch: Partial<JobDraft>) =>
    setDraft((previous) => {
      const next = { ...previous, ...patch };
      // Model ids belong to one agent: a new agent starts from its default model.
      if (patch.agentKind !== undefined && patch.agentKind !== previous.agentKind && patch.model === undefined) {
        next.model = "";
      }
      if (next.scheduleType === "custom") return next;
      return { ...next, cronExpression: toCronExpression(next.scheduleType, next.scheduleTime, next.weeklyDay) };
    });

  const nextRunEstimate = useMemo(() => {
    try {
      return computeNextRunEstimate(draft.cronExpression, draft.timezone || "UTC");
    } catch {
      return null;
    }
  }, [draft.cronExpression, draft.timezone]);
  const cronDescription = describeCronExpression(draft.cronExpression, t);

  const timeoutMinutes = parseTimeoutMinutes(draft.timeoutMinutes);

  return { draft, update, nextRunEstimate, cronDescription, timeoutMinutes };
}
