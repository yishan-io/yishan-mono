import { queryOptions } from "@tanstack/react-query";
import { isNotFoundError } from "@yishan-io/core/daemon";

import { callAutomations } from "@/automations/callAutomations";
import { AutomationsUnavailableError } from "@/automations/errors";
import { automationQueryKeys } from "@/automations/queryKeys";

/** How many recent runs an automation's page shows, as on the desktop. */
export const AUTOMATION_RUN_LIMIT = 20;

/** Trying again does not help an old daemon or a deleted automation; other failures get two more tries. */
function retryOtherFailures(failureCount: number, error: unknown): boolean {
  return !(error instanceof AutomationsUnavailableError) && !isNotFoundError(error) && failureCount < 2;
}

/** A project's automations. */
export function automationListQueryOptions(nodeId: string, projectId: string) {
  return queryOptions({
    queryKey: automationQueryKeys.list(nodeId, projectId),
    queryFn: () => callAutomations((client) => client.call("automation.list", { projectId })),
    retry: retryOtherFailures,
  });
}

/** One automation: its trigger, action and state. */
export function automationQueryOptions(nodeId: string, automationId: string) {
  return queryOptions({
    queryKey: automationQueryKeys.details(nodeId, automationId),
    queryFn: () => callAutomations((client) => client.call("automation.get", { automationId })),
    retry: retryOtherFailures,
  });
}

/** An automation's recent runs, newest first. */
export function automationRunsQueryOptions(nodeId: string, automationId: string) {
  return queryOptions({
    queryKey: automationQueryKeys.runs(nodeId, automationId),
    queryFn: () =>
      callAutomations((client) => client.call("automation.listRuns", { automationId, limit: AUTOMATION_RUN_LIMIT })),
    retry: retryOtherFailures,
  });
}
