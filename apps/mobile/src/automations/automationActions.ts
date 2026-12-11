import type { Automation, AutomationRun } from "@yishan-io/core/daemon/generated";

import { callAutomations } from "@/automations/callAutomations";
import { AUTOMATION_RUN_LIMIT } from "@/automations/queries";
import { automationQueryKeys } from "@/automations/queryKeys";
import { queryClient } from "@/queryClient";

/** How long after a run started another tap still counts as the same one; the daemon would run it twice. */
export const RUN_NOW_HOLD_MS = 1000;

/** The run-now requests in flight, by computer and automation. */
const startingRuns = new Map<string, Promise<void>>();

/** Reads the automations again: also after a failure, since a request that timed out may have worked. */
function refreshAutomations(nodeId: string): void {
  // fire-and-forget: refetching reports its own errors through the queries.
  void queryClient.invalidateQueries({ queryKey: automationQueryKeys.all(nodeId) });
}

/** Pauses or resumes an automation; what is shown changes once the computer has done it. */
export async function setAutomationStatus(
  nodeId: string,
  automationId: string,
  status: "active" | "paused",
): Promise<void> {
  try {
    const automation = await callAutomations((client) => client.call("automation.setStatus", { automationId, status }));
    queryClient.setQueryData<Automation>(automationQueryKeys.details(nodeId, automationId), automation);
  } finally {
    refreshAutomations(nodeId);
  }
}

async function startRun(nodeId: string, automationId: string): Promise<void> {
  try {
    const { run } = await callAutomations((client) => client.call("automation.runNow", { automationId }));
    queryClient.setQueryData<AutomationRun[]>(automationQueryKeys.runs(nodeId, automationId), (runs) =>
      !runs || runs.some((item) => item.id === run.id) ? runs : [run, ...runs].slice(0, AUTOMATION_RUN_LIMIT),
    );
  } finally {
    refreshAutomations(nodeId);
  }
  await new Promise((resolve) => setTimeout(resolve, RUN_NOW_HOLD_MS));
}

/**
 * Runs an automation once. A second call while the first is in flight, or just after it, starts nothing: it waits
 * for the first, whose own caller reports a failure.
 */
export function runAutomationNow(nodeId: string, automationId: string): Promise<void> {
  const key = `${nodeId}:${automationId}`;
  const starting = startingRuns.get(key);
  if (starting) return starting.catch(() => undefined);
  const started = startRun(nodeId, automationId).finally(() => startingRuns.delete(key));
  startingRuns.set(key, started);
  return started;
}
