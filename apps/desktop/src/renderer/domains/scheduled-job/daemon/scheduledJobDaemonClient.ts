import { call } from "@renderer/rpc";
import type { ScheduledJobCreateParams, ScheduledJobUpdateParams } from "@shared/contracts/generated/daemon";
import type { ScheduledJobRecord, ScheduledJobRunRecord } from "../schedule/scheduledJobTypes";

// Scheduled jobs are owned and run by the local daemon (scheduledJob.* RPC).

/** Editable definition fields accepted by the daemon. */
export type UpdateScheduledJobInput = Omit<ScheduledJobUpdateParams, "organizationId" | "jobId">;

/** Creation fields; the organization is supplied separately by the client. */
export type CreateScheduledJobInput = Omit<ScheduledJobCreateParams, "organizationId">;

/** Lists all scheduled jobs for one organization. */
export async function listScheduledJobs(orgId: string): Promise<ScheduledJobRecord[]> {
  return call("scheduledJob.list", { organizationId: orgId });
}

/** Creates a new scheduled job on this daemon's node. */
export async function createScheduledJob(orgId: string, input: CreateScheduledJobInput): Promise<ScheduledJobRecord> {
  return call("scheduledJob.create", { organizationId: orgId, ...input });
}

/** Pauses one scheduled job. */
export async function pauseScheduledJob(orgId: string, jobId: string): Promise<ScheduledJobRecord> {
  return call("scheduledJob.pause", { organizationId: orgId, jobId });
}

/** Resumes one paused scheduled job. */
export async function resumeScheduledJob(orgId: string, jobId: string): Promise<ScheduledJobRecord> {
  return call("scheduledJob.resume", { organizationId: orgId, jobId });
}

/** Lists the most recent runs for one scheduled job (default limit: 20). */
export async function listScheduledJobRuns(orgId: string, jobId: string, limit = 20): Promise<ScheduledJobRunRecord[]> {
  return call("scheduledJob.listRuns", { organizationId: orgId, jobId, limit });
}

/** Updates one scheduled job's editable fields. */
export async function updateScheduledJob(
  orgId: string,
  jobId: string,
  input: UpdateScheduledJobInput,
): Promise<ScheduledJobRecord> {
  return call("scheduledJob.update", { organizationId: orgId, jobId, ...input });
}

/** Deletes one scheduled job and its run history. */
export async function deleteScheduledJob(orgId: string, jobId: string): Promise<void> {
  await call("scheduledJob.delete", { organizationId: orgId, jobId });
}

/** Triggers one scheduled job immediately. */
export async function runScheduledJobNow(orgId: string, jobId: string): Promise<ScheduledJobRunRecord> {
  const response = await call("scheduledJob.runNow", { organizationId: orgId, jobId });
  return response.run;
}
