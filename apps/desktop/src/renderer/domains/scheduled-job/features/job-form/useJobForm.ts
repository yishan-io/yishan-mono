import type { Job } from "@shared/contracts/generated/daemon";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { computeNextRunEstimate, describeCronExpression } from "../../schedule/scheduledJobScheduleDisplay";
import { type ScheduleType, inferScheduleFromCron, toCronExpression } from "../../schedule/scheduledJobScheduleRules";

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
    };
  }
  const { name, prompt, cronExpression, timezone } = job;
  return { name, prompt, cronExpression, timezone, projectId: job.projectId, ...inferScheduleFromCron(cronExpression) };
}

/** Draft of a new scheduled job, or of an edit to `job`, with its schedule preview. */
export function useJobForm(job: Job | undefined, defaultProjectId: string) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => getInitialDraft(job, defaultProjectId));

  const update = (patch: Partial<JobDraft>) =>
    setDraft((previous) => {
      const next = { ...previous, ...patch };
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

  return { draft, update, nextRunEstimate, cronDescription };
}
