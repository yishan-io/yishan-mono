import { request } from "@renderer/rpc";
import type { ScheduledJobRecord, ScheduledJobRunRecord } from "../schedule/scheduledJobTypes";

// Scheduled jobs are owned and run by the local daemon (scheduledJob.* RPC).

export type UpdateScheduledJobInput = {
  name?: string;
  nodeId?: string;
  agentKind?: string;
  prompt?: string;
  model?: string | null;
  command?: string | null;
  cronExpression?: string;
  timezone?: string;
};

export type CreateScheduledJobInput = {
  name: string;
  projectId: string;
  nodeId: string;
  cronExpression: string;
  prompt: string;
  agentKind?: string;
  model?: string;
  command?: string;
  timezone?: string;
};

/** Lists all scheduled jobs for one organization. */
export async function listScheduledJobs(orgId: string): Promise<ScheduledJobRecord[]> {
  return (await request("scheduledJob.list", { organizationId: orgId })) as ScheduledJobRecord[];
}

/** Creates a new scheduled job on this daemon's node. */
export async function createScheduledJob(orgId: string, input: CreateScheduledJobInput): Promise<ScheduledJobRecord> {
  return (await request("scheduledJob.create", { organizationId: orgId, ...input })) as ScheduledJobRecord;
}

/** Pauses one scheduled job. */
export async function pauseScheduledJob(orgId: string, jobId: string): Promise<ScheduledJobRecord> {
  return (await request("scheduledJob.pause", { organizationId: orgId, jobId })) as ScheduledJobRecord;
}

/** Resumes one paused scheduled job. */
export async function resumeScheduledJob(orgId: string, jobId: string): Promise<ScheduledJobRecord> {
  return (await request("scheduledJob.resume", { organizationId: orgId, jobId })) as ScheduledJobRecord;
}

/** Lists the most recent runs for one scheduled job (default limit: 20). */
export async function listScheduledJobRuns(orgId: string, jobId: string, limit = 20): Promise<ScheduledJobRunRecord[]> {
  return (await request("scheduledJob.listRuns", { organizationId: orgId, jobId, limit })) as ScheduledJobRunRecord[];
}

/** Updates one scheduled job's editable fields. */
export async function updateScheduledJob(
  orgId: string,
  jobId: string,
  input: UpdateScheduledJobInput,
): Promise<ScheduledJobRecord> {
  return (await request("scheduledJob.update", { organizationId: orgId, jobId, ...input })) as ScheduledJobRecord;
}

/** Deletes one scheduled job and its run history. */
export async function deleteScheduledJob(orgId: string, jobId: string): Promise<void> {
  await request("scheduledJob.delete", { organizationId: orgId, jobId });
}

/** Triggers one scheduled job immediately. */
export async function runScheduledJobNow(orgId: string, jobId: string): Promise<ScheduledJobRunRecord> {
  const response = (await request("scheduledJob.runNow", { organizationId: orgId, jobId })) as {
    run: ScheduledJobRunRecord;
  };
  return response.run;
}
