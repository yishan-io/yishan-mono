import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { ScheduledJobCreateParams, ScheduledJobUpdateParams } from "@shared/contracts/generated/daemon";
import type { Job } from "@shared/contracts/generated/daemon";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  prependRun,
  removeJob,
  scheduledJobKeys,
  scheduledJobQueries,
  upsertJob,
} from "../queries/scheduledJobQueries";

/** The scheduled jobs. */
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
  return (job: Job) => {
    queryClient.setQueryData(scheduledJobKeys.list(scope), (jobs: Job[] | undefined) => upsertJob(jobs, job));
  };
}

export function useCreateScheduledJob() {
  const scope = useQueryScope();
  const upsert = useUpsertJob();
  return useMutation({
    mutationFn: (input: ScheduledJobCreateParams) => daemonClient.call("scheduledJob.create", input),
    onSuccess: upsert,
  });
}

export function useUpdateScheduledJob(jobId: string) {
  const scope = useQueryScope();
  const upsert = useUpsertJob();
  return useMutation({
    mutationFn: (input: Omit<ScheduledJobUpdateParams, "jobId">) =>
      daemonClient.call("scheduledJob.update", { jobId, ...input }),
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
    mutationFn: () => daemonClient.call("scheduledJob.pause", { jobId }),
    onSuccess: upsert,
  });
  const resume = useMutation({
    mutationKey,
    mutationFn: () => daemonClient.call("scheduledJob.resume", { jobId }),
    onSuccess: upsert,
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: () => daemonClient.call("scheduledJob.delete", { jobId }),
    onSuccess: () => {
      queryClient.setQueryData(scheduledJobKeys.list(scope), (jobs: Job[] | undefined) => removeJob(jobs, jobId));
    },
  });
  const runNow = useMutation({
    mutationKey,
    mutationFn: () => daemonClient.call("scheduledJob.runNow", { jobId }),
    onSuccess: ({ run }) => {
      queryClient.setQueryData(scheduledJobKeys.runs(scope, jobId), (runs: Parameters<typeof prependRun>[0]) =>
        prependRun(runs, run),
      );
    },
  });
  return { pause, resume, remove, runNow };
}
