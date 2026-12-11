import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";
import type { Automation, AutomationRun } from "@yishan-io/core/daemon/generated";

/** How many recent runs the detail view shows. */
export const AUTOMATION_RUN_LIMIT = 20;

/** How many recent events the test menu offers to replay. */
export const AUTOMATION_EVENT_LIMIT = 10;

/** While a run is pending or running, the runs list polls at this interval. */
const ACTIVE_RUN_POLL_MS = 10_000;

export const automationKeys = {
  all: (scope: QueryScope) => [scope, "automation"] as const,
  list: (scope: QueryScope) => [...automationKeys.all(scope), "list"] as const,
  runs: (scope: QueryScope, automationId: string) => [...automationKeys.all(scope), "runs", automationId] as const,
  events: (scope: QueryScope, automationId: string) => [...automationKeys.all(scope), "events", automationId] as const,
  triggerTypes: (scope: QueryScope) => [...automationKeys.all(scope), "triggerTypes"] as const,
  /** Mutation key for actions on one automation, so every view can see it is busy. */
  action: (scope: QueryScope, automationId: string) => [...automationKeys.all(scope), "action", automationId] as const,
};

export const automationQueries = {
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: automationKeys.list(scope),
      queryFn: () => daemonClient.call("automation.list", {}),
    }),
  runs: (scope: QueryScope, automationId: string) =>
    queryOptions({
      queryKey: automationKeys.runs(scope, automationId),
      queryFn: () => daemonClient.call("automation.listRuns", { automationId, limit: AUTOMATION_RUN_LIMIT }),
      enabled: Boolean(automationId),
      refetchInterval: (query) =>
        query.state.data?.some((run) => run.status === "pending" || run.status === "running")
          ? ACTIVE_RUN_POLL_MS
          : false,
    }),
  /** Recent events of the automation's trigger that a test can replay. */
  events: (scope: QueryScope, automationId: string) =>
    queryOptions({
      queryKey: automationKeys.events(scope, automationId),
      queryFn: () => daemonClient.call("automation.recentEvents", { automationId, limit: AUTOMATION_EVENT_LIMIT }),
      enabled: Boolean(automationId),
    }),
  /** The triggers the daemon offers and the prompt variables of each; they change only with the daemon. */
  triggerTypes: (scope: QueryScope) =>
    queryOptions({
      queryKey: automationKeys.triggerTypes(scope),
      queryFn: () => daemonClient.call("automation.triggerTypes", {}),
      staleTime: Number.POSITIVE_INFINITY,
    }),
};

/** Replaces the automation with the same id, or appends it. */
export function upsertAutomation(automations: Automation[] | undefined, automation: Automation): Automation[] {
  const current = automations ?? [];
  return current.some((item) => item.id === automation.id)
    ? current.map((item) => (item.id === automation.id ? automation : item))
    : [...current, automation];
}

export function removeAutomation(automations: Automation[] | undefined, automationId: string) {
  return automations?.filter((automation) => automation.id !== automationId);
}

/** Puts a just-started run at the top of the runs list, keeping the display limit. */
export function prependRun(runs: AutomationRun[] | undefined, run: AutomationRun): AutomationRun[] {
  const current = runs ?? [];
  if (current.some((item) => item.id === run.id)) return current;
  return [run, ...current].slice(0, AUTOMATION_RUN_LIMIT);
}
