/**
 * What a pull request check's state means. The daemon passes GitHub's states through unchanged: a check run's
 * conclusion (or its status before it concludes), a commit status context's state, or a deployment's state.
 */
export type CheckStateKind = "success" | "failure" | "skipped" | "running" | "waiting";

const failingCheckStates = new Set([
  "FAILURE",
  "TIMED_OUT",
  "CANCELLED",
  "ACTION_REQUIRED",
  "STARTUP_FAILURE",
  "ERROR",
]);
const skippedCheckStates = new Set(["SKIPPED", "NEUTRAL", "STALE"]);
const runningCheckStates = new Set(["IN_PROGRESS"]);

/** Classifies a check state; states it does not know (QUEUED, PENDING, WAITING, ...) are waiting. */
export function checkStateKind(state: string): CheckStateKind {
  const normalized = state.toUpperCase();
  if (normalized === "SUCCESS") return "success";
  if (failingCheckStates.has(normalized)) return "failure";
  if (skippedCheckStates.has(normalized)) return "skipped";
  if (runningCheckStates.has(normalized)) return "running";
  return "waiting";
}

/** Whether the check failed. */
export function isFailingCheckState(state: string): boolean {
  return checkStateKind(state) === "failure";
}

/** Whether the check has finished: it passed, failed or was skipped. */
export function isSettledCheckState(state: string): boolean {
  const kind = checkStateKind(state);
  return kind !== "running" && kind !== "waiting";
}
