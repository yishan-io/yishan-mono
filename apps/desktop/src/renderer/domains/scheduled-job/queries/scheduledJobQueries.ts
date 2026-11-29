import type { QueryScope } from "@renderer/domains/session";
import { queryOptions } from "@tanstack/react-query";
import { listScheduledJobRuns, listScheduledJobs } from "../daemon/scheduledJobDaemonClient";
import type { ScheduledJobRecord, ScheduledJobRunRecord } from "../schedule/scheduledJobTypes";

/** How many recent runs the detail view shows. */
export const SCHEDULED_JOB_RUN_LIMIT = 20;

/** While a run is pending or running, the runs list polls at this interval. */
const ACTIVE_RUN_POLL_MS = 10_000;

export const scheduledJobKeys = {
  all: (scope: QueryScope) => [scope, "scheduled-job"] as const,
  list: (scope: QueryScope) => [...scheduledJobKeys.all(scope), "list"] as const,
  runs: (scope: QueryScope, jobId: string) => [...scheduledJobKeys.all(scope), "runs", jobId] as const,
  /** Mutation key for actions on one job, so every view can see it is busy. */
  action: (scope: QueryScope, jobId: string) => [...scheduledJobKeys.all(scope), "action", jobId] as const,
};

/** Scheduled jobs belong to an organization; without one there is nothing to load. */
export function requireOrganization(scope: QueryScope): string {
  if (!scope.organizationId) throw new Error("No organization selected");
  return scope.organizationId;
}

export const scheduledJobQueries = {
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: scheduledJobKeys.list(scope),
      queryFn: () => listScheduledJobs(requireOrganization(scope)),
      enabled: Boolean(scope.organizationId),
    }),
  runs: (scope: QueryScope, jobId: string) =>
    queryOptions({
      queryKey: scheduledJobKeys.runs(scope, jobId),
      queryFn: () => listScheduledJobRuns(requireOrganization(scope), jobId, SCHEDULED_JOB_RUN_LIMIT),
      enabled: Boolean(scope.organizationId && jobId),
      refetchInterval: (query) =>
        query.state.data?.some((run) => run.status === "pending" || run.status === "running")
          ? ACTIVE_RUN_POLL_MS
          : false,
    }),
};

/** Replaces the job with the same id, or appends it. */
export function upsertJob(jobs: ScheduledJobRecord[] | undefined, job: ScheduledJobRecord): ScheduledJobRecord[] {
  const current = jobs ?? [];
  return current.some((item) => item.id === job.id)
    ? current.map((item) => (item.id === job.id ? job : item))
    : [...current, job];
}

export function removeJob(jobs: ScheduledJobRecord[] | undefined, jobId: string): ScheduledJobRecord[] | undefined {
  return jobs?.filter((job) => job.id !== jobId);
}

/** Puts a just-started run at the top of the runs list, keeping the display limit. */
export function prependRun(
  runs: ScheduledJobRunRecord[] | undefined,
  run: ScheduledJobRunRecord,
): ScheduledJobRunRecord[] {
  const current = runs ?? [];
  if (current.some((item) => item.id === run.id)) return current;
  return [run, ...current].slice(0, SCHEDULED_JOB_RUN_LIMIT);
}
