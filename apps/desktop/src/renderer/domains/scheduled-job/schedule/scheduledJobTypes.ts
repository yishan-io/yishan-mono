import type { Job, Run } from "@shared/contracts/generated/daemon";

/** Whether a scheduled job runs on its schedule, as returned by the daemon. */
export type ScheduledJobStatus = Job["status"];

/** The outcome of a job's most recent run, or null when it has not run. */
export type ScheduledJobLastRunStatus = Job["lastRunStatus"];

/** One scheduled job returned by the daemon. */
export type ScheduledJobRecord = Job;

/** The status of one scheduled job run, as returned by the daemon. */
export type ScheduledJobRunStatus = Run["status"];

/** One scheduled job run returned by the daemon, including its trigger. */
export type ScheduledJobRunRecord = Run;
