import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Automation,
  AutomationCreateParams,
  AutomationRunNowResult,
  AutomationUpdateParams,
} from "@yishan-io/core/daemon/generated";
import {
  automationKeys,
  automationQueries,
  prependRun,
  removeAutomation,
  upsertAutomation,
} from "../queries/automationQueries";

/** The automations. */
export function useAutomationsQuery() {
  return useQuery(automationQueries.list(useQueryScope()));
}

/** Recent runs of one automation; polls while a run is in progress. */
export function useAutomationRunsQuery(automationId: string) {
  return useQuery(automationQueries.runs(useQueryScope(), automationId));
}

/** Recent events of the automation's trigger that a test can replay. */
export function useAutomationEventsQuery(automationId: string, enabled: boolean) {
  return useQuery({ ...automationQueries.events(useQueryScope(), automationId), enabled });
}

/** The triggers the daemon offers, with their prompt variables. */
export function useTriggerTypesQuery() {
  return useQuery(automationQueries.triggerTypes(useQueryScope()));
}

function useUpsertAutomation() {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  return (automation: Automation) => {
    queryClient.setQueryData(automationKeys.list(scope), (automations: Automation[] | undefined) =>
      upsertAutomation(automations, automation),
    );
  };
}

export function useCreateAutomation() {
  const upsert = useUpsertAutomation();
  return useMutation({
    mutationFn: (input: AutomationCreateParams) => daemonClient.call("automation.create", input),
    onSuccess: upsert,
  });
}

export function useUpdateAutomation(automationId: string) {
  const upsert = useUpsertAutomation();
  return useMutation({
    mutationFn: (input: Omit<AutomationUpdateParams, "automationId">) =>
      daemonClient.call("automation.update", { automationId, ...input }),
    onSuccess: upsert,
  });
}

/** True while pause, resume, delete, run-now or a test is in flight for the automation, in any view. */
export function useIsAutomationBusy(automationId: string): boolean {
  return useIsMutating({ mutationKey: automationKeys.action(useQueryScope(), automationId) }) > 0;
}

/** Pause, resume, delete, run-now and replay-test for one automation; they share a busy mutation key. */
export function useAutomationActions(automationId: string) {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  const upsert = useUpsertAutomation();
  const mutationKey = automationKeys.action(scope, automationId);
  const showRun = ({ run }: AutomationRunNowResult) => {
    queryClient.setQueryData(automationKeys.runs(scope, automationId), (runs: Parameters<typeof prependRun>[0]) =>
      prependRun(runs, run),
    );
  };
  const setStatus = (status: "active" | "paused") =>
    daemonClient.call("automation.setStatus", { automationId, status });
  const pause = useMutation({ mutationKey, mutationFn: () => setStatus("paused"), onSuccess: upsert });
  const resume = useMutation({ mutationKey, mutationFn: () => setStatus("active"), onSuccess: upsert });
  const remove = useMutation({
    mutationKey,
    mutationFn: () => daemonClient.call("automation.delete", { automationId }),
    onSuccess: () => {
      queryClient.setQueryData(automationKeys.list(scope), (automations: Automation[] | undefined) =>
        removeAutomation(automations, automationId),
      );
    },
  });
  const runNow = useMutation({
    mutationKey,
    mutationFn: () => daemonClient.call("automation.runNow", { automationId }),
    onSuccess: showRun,
  });
  const replay = useMutation({
    mutationKey,
    mutationFn: (eventId: string) => daemonClient.call("automation.test", { automationId, eventId }),
    onSuccess: showRun,
  });
  return { pause, resume, remove, runNow, replay };
}
