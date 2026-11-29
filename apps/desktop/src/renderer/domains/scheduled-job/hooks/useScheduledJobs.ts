import { useQueryScope } from "@renderer/domains/session";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type CreateScheduledJobInput,
  type UpdateScheduledJobInput,
  createScheduledJob,
  deleteScheduledJob,
  pauseScheduledJob,
  resumeScheduledJob,
  runScheduledJobNow,
  updateScheduledJob,
} from "../daemon/scheduledJobDaemonClient";
import {
  prependRun,
  removeJob,
  requireOrganization,
  scheduledJobKeys,
  scheduledJobQueries,
  upsertJob,
} from "../queries/scheduledJobQueries";
import type { ScheduledJobRecord } from "../schedule/scheduledJobTypes";

/** The selected organization's scheduled jobs. */
export function useScheduledJobsQuery() {
  return useQuery(scheduledJobQueries.list(useQueryScope()));
}

/** Recent runs of one job; polls while a run is in progress. */
export function useScheduledJobRunsQuery(jobId: string) {
  return useQuery(scheduledJobQueries.runs(useQueryScope(), jobId));
}

function useUpsertJob() {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  return (job: ScheduledJobRecord) => {
    queryClient.setQueryData(scheduledJobKeys.list(scope), (jobs: ScheduledJobRecord[] | undefined) =>
      upsertJob(jobs, job),
    );
  };
}

export function useCreateScheduledJob() {
  const scope = useQueryScope();
  const upsert = useUpsertJob();
  return useMutation({
    mutationFn: (input: CreateScheduledJobInput) => createScheduledJob(requireOrganization(scope), input),
    onSuccess: upsert,
  });
}

export function useUpdateScheduledJob(jobId: string) {
  const scope = useQueryScope();
  const upsert = useUpsertJob();
  return useMutation({
    mutationFn: (input: UpdateScheduledJobInput) => updateScheduledJob(requireOrganization(scope), jobId, input),
    onSuccess: upsert,
  });
}

/** True while pause, resume, delete or run-now is in flight for the job, in any view. */
export function useIsScheduledJobBusy(jobId: string): boolean {
  return useIsMutating({ mutationKey: scheduledJobKeys.action(useQueryScope(), jobId) }) > 0;
}

/** Pause, resume, delete and run-now for one job; they share a busy mutation key. */
export function useScheduledJobActions(jobId: string) {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  const upsert = useUpsertJob();
  const mutationKey = scheduledJobKeys.action(scope, jobId);
  const pause = useMutation({
    mutationKey,
    mutationFn: () => pauseScheduledJob(requireOrganization(scope), jobId),
    onSuccess: upsert,
  });
  const resume = useMutation({
    mutationKey,
    mutationFn: () => resumeScheduledJob(requireOrganization(scope), jobId),
    onSuccess: upsert,
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: () => deleteScheduledJob(requireOrganization(scope), jobId),
    onSuccess: () => {
      queryClient.setQueryData(scheduledJobKeys.list(scope), (jobs: ScheduledJobRecord[] | undefined) =>
        removeJob(jobs, jobId),
      );
    },
  });
  const runNow = useMutation({
    mutationKey,
    mutationFn: () => runScheduledJobNow(requireOrganization(scope), jobId),
    onSuccess: (run) => {
      queryClient.setQueryData(scheduledJobKeys.runs(scope, jobId), (runs: Parameters<typeof prependRun>[0]) =>
        prependRun(runs, run),
      );
    },
  });
  return { pause, resume, remove, runNow };
}
